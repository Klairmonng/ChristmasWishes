import { HTTP_STATUS, validateClaimInput, type ChildrenView, type ErrorCode, type FieldErrors } from '@cw/core';
import type { Env, Runtime } from './env';
import { callBackend } from './backend';

export const CHILDREN_KEY = 'children-v2';
const CHILDREN_TTL = 30;
const MAX_BODY = 10_000;

const API_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: API_HEADERS });
const fail = (error: ErrorCode, fields?: FieldErrors) =>
  json(HTTP_STATUS[error] ?? 500, fields ? { ok: false, error, fields } : { ok: false, error });

type ChildrenPayload = ChildrenView & { turnstileSiteKey: string };

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function getChildren(env: Env, rt: Runtime): Promise<ChildrenPayload | null> {
  const cached = await rt.cache.get(CHILDREN_KEY);
  if (cached) return JSON.parse(cached) as ChildrenPayload;
  const r = await callBackend<ChildrenView>(env, rt, 'listChildren', {});
  if (!r.ok) return null;
  const payload = { ...r.value, turnstileSiteKey: env.TURNSTILE_SITEKEY };
  await rt.cache.put(CHILDREN_KEY, JSON.stringify(payload), CHILDREN_TTL);
  return payload;
}

async function verifyTurnstile(env: Env, rt: Runtime, token: unknown, ip: string | null): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) {
    if (env.ENVIRONMENT === 'local') return true;
    console.warn('[turnstile] failed: TURNSTILE_SECRET is not set'); // never skipped outside local
    return false;
  }
  if (typeof token !== 'string' || !token || token.length > 2048) {
    console.warn('[turnstile] failed: no token from the form (security check not finished)');
    return false;
  }
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  try {
    const res = await rt.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const out = (await res.json()) as { success?: boolean; action?: string; hostname?: string; 'error-codes'?: unknown };
    const ok = out.success === true && (!out.action || out.action === 'claim');
    // Shown by `wrangler tail`: says whether the secret is wrong, the token was reused, and so on.
    if (!ok) console.warn('[turnstile] failed:', JSON.stringify({ codes: out['error-codes'] ?? [], action: out.action, hostname: out.hostname }));
    return ok;
  } catch (err) {
    console.warn('[turnstile] siteverify unreachable:', String(err));
    return false;
  }
}

const passthrough = async (env: Env, rt: Runtime, op: 'confirmClaim' | 'getStatus' | 'cancelClaim' | 'setTracking', payload: Record<string, unknown>) => {
  const r = await callBackend<Record<string, unknown>>(env, rt, op, payload);
  return r.ok ? json(200, { ok: true, ...r.value }) : fail(r.error, r.fields);
};

export async function handleApi(req: Request, env: Env, rt: Runtime): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  const ip = req.headers.get('CF-Connecting-IP');
  const who = ip ?? 'local';

  try {
    if (!rt.limiter.allow(`api:${who}`, 60, 60_000)) return fail('rate_limited');

    if (req.method === 'GET' && path === '/api/children') {
      const data = await getChildren(env, rt);
      return data ? json(200, { ok: true, ...data }) : fail('backend_unavailable');
    }
    if (req.method === 'GET' && path === '/api/health') {
      const r = await callBackend(env, rt, 'health', {});
      return json(r.ok ? 200 : 503, { ok: r.ok, backend: r.ok ? 'up' : 'down' });
    }
    if (req.method !== 'POST') return json(405, { ok: false, error: 'bad_request' });

    const body = await readJson(req);
    if (!body) return fail('bad_request');

    switch (path) {
      case '/api/claims': {
        if (!rt.limiter.allow(`claim:${who}`, 5, 600_000)) return fail('rate_limited');
        if (typeof body.website === 'string' && body.website !== '') return fail('bad_request'); // honeypot
        const children = await getChildren(env, rt);
        if (!children) return fail('backend_unavailable');
        if (!children.campaign.open) return fail('campaign_closed');
        const input = validateClaimInput(body, children.campaign);
        if (!input.ok) return fail(input.error, input.fields);
        if (!(await verifyTurnstile(env, rt, body.turnstileToken, ip))) return fail('turnstile_failed');
        const r = await callBackend<{ statusToken: string }>(env, rt, 'createClaim', { ...body, consent: body.consent === true });
        // A backend validation error after ours passed means the cached settings are out of date.
        if (r.ok || r.error === 'child_taken' || r.error === 'validation') await rt.cache.delete(CHILDREN_KEY);
        return r.ok ? json(201, { ok: true, statusToken: r.value.statusToken }) : fail(r.error, r.fields);
      }
      case '/api/claims/confirm':
        return passthrough(env, rt, 'confirmClaim', { confirmToken: body.confirmToken });
      case '/api/status':
        return passthrough(env, rt, 'getStatus', { statusToken: body.statusToken });
      case '/api/claims/cancel': {
        const res = await passthrough(env, rt, 'cancelClaim', { statusToken: body.statusToken });
        if (res.ok) await rt.cache.delete(CHILDREN_KEY);
        return res;
      }
      case '/api/claims/tracking':
        return passthrough(env, rt, 'setTracking', {
          statusToken: body.statusToken,
          courier: body.courier,
          trackingNumber: body.trackingNumber,
        });
      default:
        return json(404, { ok: false, error: 'not_found' });
    }
  } catch {
    return fail('internal');
  }
}
