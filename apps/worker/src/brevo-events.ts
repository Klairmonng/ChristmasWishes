import type { Env } from './env';
import { parseBrevoEvents, type EmailEvent } from './store/email-events';

/** The address Brevo's webhook calls. */
export const BREVO_EVENTS_PATH = '/api/brevo-events';

const MAX_BODY = 200_000;
/** Shorter secrets are refused, so a guessable one never switches the webhook on. */
const MIN_SECRET = 16;

export interface EmailEventStore {
  recordEmailEvents(events: EmailEvent[]): number | Promise<number>;
}

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });

/** Same length and same characters, without stopping at the first difference. */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * The secret from the request: the last part of the path (https://example.org/api/brevo-events/SECRET, the
 * form Brevo's webhook page accepts), or Basic auth (any user name), or a bearer token (webhook made through
 * Brevo's API).
 */
function secretFrom(req: Request): string {
  const rest = new URL(req.url).pathname.slice(BREVO_EVENTS_PATH.length + 1).replace(/\/+$/, '');
  if (rest) return rest;
  const auth = req.headers.get('Authorization') ?? '';
  const bearer = auth.match(/^Bearer\s+(\S+)$/i);
  if (bearer) return bearer[1]!;
  const basic = auth.match(/^Basic\s+(\S+)$/i);
  if (basic) {
    try {
      const decoded = new TextDecoder().decode(Uint8Array.from(atob(basic[1]!), (c) => c.charCodeAt(0)));
      return decoded.slice(decoded.indexOf(':') + 1);
    } catch {
      return '';
    }
  }
  return '';
}

/**
 * Brevo's transactional webhook: bounces and blocked emails are stored, so /admin shows which donors did not
 * get their email. Off (404) unless BREVO_WEBHOOK_SECRET is set and the Cloudflare backend is used.
 */
export async function handleBrevoEvents(req: Request, env: Env, store: () => EmailEventStore, now = Date.now()): Promise<Response> {
  const secret = (env.BREVO_WEBHOOK_SECRET ?? '').trim();
  if (env.BACKEND !== 'do' || secret.length < MIN_SECRET) return reply(404, { ok: false, error: 'not_found' });
  if (req.method !== 'POST') return reply(405, { ok: false, error: 'method_not_allowed' });
  if (!sameSecret(secretFrom(req), secret)) return reply(401, { ok: false, error: 'unauthorized' });

  const declared = Number(req.headers.get('Content-Length') ?? 0);
  if (declared > MAX_BODY) return reply(413, { ok: false, error: 'too_large' });
  const text = await req.text();
  if (text.length > MAX_BODY) return reply(413, { ok: false, error: 'too_large' });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { ok: false, error: 'bad_json' });
  }

  const events = parseBrevoEvents(body, now);
  // Delivered, opened and the like: Brevo gets a 200 so it does not keep sending them.
  if (!events.length) return reply(200, { ok: true, stored: 0 });
  try {
    return reply(200, { ok: true, stored: await store().recordEmailEvents(events) });
  } catch {
    // Brevo tries again later on an error.
    return reply(503, { ok: false, error: 'backend_unavailable' });
  }
}
