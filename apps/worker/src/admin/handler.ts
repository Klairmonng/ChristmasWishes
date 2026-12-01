import type { Env } from '../env';
import { listFromVar } from '../store/senders';
import type { AdminSnapshot, SnapshotOptions } from '../store/core';
import { adminAllowlist, verifyAccess } from './access';
import { claimsCsv, childrenCsv } from './csv';
import { ADMIN_CSS, adminRedirect, parseAdminView, renderAdminPage } from './page';

/** What the admin handler needs from the store (the Durable Object stub, or a fake in tests). */
export interface AdminStore {
  /** `exported`: the snapshot is for a CSV download, which is written to the audit log. `log`: the Log tab's lines. */
  adminSnapshot(identity: string, opts?: SnapshotOptions): Promise<AdminSnapshot>;
  adminAction(identity: string, csrf: string, path: string, form: [string, string][]): Promise<{ ok: boolean; section?: string; error?: string }>;
  emailPreview(kind: string, lang: string): Promise<string | null>;
  outboxContent(id: number): Promise<{ html: string; text: string } | null>;
}

export interface AdminDeps {
  store: () => AdminStore;
  fetch: typeof fetch;
  /** Called after a change, so the public children list shows it at once. */
  onChange: () => Promise<void>;
}

const MAX_FORM = 200_000;
const BASE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  // Not `no-referrer`: with it, browsers that follow the standard strictly (Firefox) send `Origin: null` on
  // the page's own form posts. `same-origin` still sends nothing to other sites.
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};
const PAGE_CSP = "default-src 'none'; style-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
// Email HTML uses inline styles. No scripts, no forms, no remote images (they would tell a stranger
// who opened the preview), and `sandbox` gives the page no access to the admin's session.
const EMAIL_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox";

const respond = (status: number, body: string, type: string, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { ...BASE_HEADERS, 'Content-Type': type, ...extra } });
const text = (status: number, body: string) => respond(status, body, 'text/plain; charset=utf-8');

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** Added by tunnels and proxies (cloudflared, ngrok, a router). Any of them means the request came from outside. */
const PROXY_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'x-real-ip', 'cf-ray', 'cf-visitor', 'cdn-loop', 'cf-warp-tag-id', 'cf-ipcountry'];

/**
 * A request made on this computer, not through a tunnel or from the network.
 * Whoever can reach the port can fake every header, so this is only the second line of defence;
 * the first is that `npm run local:cf` listens on 127.0.0.1 alone.
 */
export function isLocalRequest(req: Request): boolean {
  if (!LOOPBACK_HOSTS.has(new URL(req.url).hostname)) return false;
  const ip = req.headers.get('CF-Connecting-IP');
  if (ip && !LOOPBACK_IPS.has(ip)) return false;
  return !PROXY_HEADERS.some((h) => req.headers.has(h));
}

/** Who is asking: verified by the Cloudflare Access token. Local development on this computer needs none. */
export async function adminIdentity(req: Request, env: Env, fetchFn: typeof fetch): Promise<{ ok: true; identity: string } | { ok: false; reason: string }> {
  const local = env.ENVIRONMENT === 'local';
  if (local && !env.ACCESS_AUD && isLocalRequest(req)) return { ok: true, identity: 'local' };
  return verifyAccess(
    req.headers.get('Cf-Access-Jwt-Assertion'),
    {
      teamDomain: env.ACCESS_TEAM_DOMAIN ?? '',
      aud: env.ACCESS_AUD ?? '',
      allowed: adminAllowlist(listFromVar(env.ADMIN_EMAILS)),
      requireAllowed: !local,
    },
    fetchFn,
  );
}

/** Same media type a browser form sends, ignoring parameters such as charset. */
const isFormPost = (req: Request) =>
  (req.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase() === 'application/x-www-form-urlencoded';

/**
 * Form posts must come from this site. Browsers send Origin on POST, but some send `Origin: null` (for example
 * after a strict Referrer-Policy). Then Sec-Fetch-Site decides: the browser sets it and pages can't change it.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('Origin');
  if (origin && origin !== 'null') return origin === new URL(req.url).origin;
  return req.headers.get('Sec-Fetch-Site') === 'same-origin';
}

export async function handleAdmin(req: Request, env: Env, deps: AdminDeps): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/admin';

  const who = await adminIdentity(req, env, deps.fetch);
  if (!who.ok) {
    // The reason helps a stranger probe the setup, so only someone at this computer sees it (local testing);
    // everyone else, including visitors through a test tunnel, gets the live site's message.
    console.warn('[admin] refused:', who.reason);
    return text(
      403,
      env.ENVIRONMENT === 'local' && isLocalRequest(req)
        ? `Forbidden: ${who.reason}.`
        : 'Forbidden. Organizers: open /admin again and sign in. The site admin can find the reason in the Worker logs.',
    );
  }
  const store = deps.store();

  try {
    if (req.method === 'GET') {
      if (path === '/admin') {
        // One tab at a time (?tab=); only known values from the query string are used.
        const view = parseAdminView(url.searchParams);
        const snap = await store.adminSnapshot(who.identity, view.tab === 'log' ? { log: view.log ?? 'problems' } : {});
        return respond(200, renderAdminPage(snap, view), 'text/html; charset=utf-8', { 'Content-Security-Policy': PAGE_CSP });
      }
      if (path === '/admin/admin.css') return respond(200, ADMIN_CSS, 'text/css; charset=utf-8');
      const exp = path.match(/^\/admin\/export\/(children|claims)\.csv$/);
      if (exp) {
        const snap = await store.adminSnapshot(who.identity, { exported: exp[1] as 'children' | 'claims' });
        const day = snap.now.slice(0, 10);
        return respond(200, exp[1] === 'children' ? childrenCsv(snap) : claimsCsv(snap), 'text/csv; charset=utf-8', {
          'Content-Disposition': `attachment; filename="${exp[1]}-${day}.csv"`,
        });
      }
      const preview = path.match(/^\/admin\/email-preview\/([a-z_]+)\/([a-z]{2})$/);
      if (preview) {
        const html = await store.emailPreview(preview[1]!, preview[2]!);
        return html ? respond(200, html, 'text/html; charset=utf-8', { 'Content-Security-Policy': EMAIL_CSP }) : text(404, 'Not found.');
      }
      const kept = path.match(/^\/admin\/outbox\/(\d+)$/);
      if (kept) {
        const m = await store.outboxContent(Number(kept[1]));
        if (!m) return text(404, 'Not found.');
        return m.html
          ? respond(200, m.html, 'text/html; charset=utf-8', { 'Content-Security-Policy': EMAIL_CSP })
          : text(200, m.text);
      }
      return text(404, 'Not found.');
    }

    if (req.method === 'POST') {
      if (!sameOrigin(req)) return text(403, 'Forbidden: the form came from another site.');
      if (!isFormPost(req)) return text(415, 'Only the forms on this page can be sent here.');
      if (Number(req.headers.get('Content-Length') ?? 0) > MAX_FORM) return text(413, 'Too large.');
      const body = await req.text();
      if (body.length > MAX_FORM) return text(413, 'Too large.');
      const form = new URLSearchParams(body);
      const csrf = form.get('csrf') ?? '';
      form.delete('csrf');
      const result = await store.adminAction(who.identity, csrf, path, [...form.entries()]);
      if (!result.ok) return text(403, 'Forbidden: the page is out of date. Reload it and try again.');
      await deps.onChange();
      // Back to the form's tab. A claim form carries the claims filter (?status=) in its action, so it is kept.
      return respond(303, '', 'text/plain; charset=utf-8', { Location: adminRedirect(result.section ?? 'tools', url.searchParams) });
    }
    return text(405, 'Method not allowed.');
  } catch (e) {
    console.error('[admin]', e instanceof Error ? e.message : e);
    return text(500, 'Something went wrong. Try again in a minute.');
  }
}
