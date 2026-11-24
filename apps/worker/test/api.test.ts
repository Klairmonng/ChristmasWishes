import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startLocalBackend } from '../../local-backend/src/server';
import { handleApi } from '../src/api';
import type { Env, Runtime, SimpleCache } from '../src/env';
import { memoryLimiter } from '../src/runtime';

const SECRET = 'worker-test-secret';
let backend: ReturnType<typeof startLocalBackend>;
let env: Env;

function memoryCache(): SimpleCache {
  const m = new Map<string, string>();
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k) };
}
const runtime = (over: Partial<Runtime> = {}): Runtime => ({ fetch, cache: memoryCache(), limiter: memoryLimiter(), ...over });

const call = (rt: Runtime, method: string, path: string, body?: unknown, e: Env = env) =>
  handleApi(
    new Request(`http://localhost${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'CF-Connecting-IP': `10.0.0.${Math.floor(Math.random() * 250)}` },
    }),
    e,
    rt,
  );

const form = (o: Record<string, unknown> = {}) => ({
  childCode: 'CW-002',
  name: 'Тест Дарител',
  phone: '0888 123 456',
  email: 'donor@example.com',
  municipality: 'Благоевград',
  address: 'ул. Тестова 1',
  pickupWindow: 'any',
  lang: 'bg',
  smsOptIn: true,
  consent: true,
  consentVersion: '2026-11-25',
  idempotencyKey: `k-${randomUUID()}`,
  website: '',
  turnstileToken: 'x',
  ...o,
});

beforeAll(async () => {
  backend = startLocalBackend({ port: 0, dataFile: null, siteUrl: 'http://localhost:8787', secret: SECRET, tickMs: 0 });
  const port = await backend.ready;
  env = {
    ASSETS: {} as Fetcher,
    ENVIRONMENT: 'local',
    BACKEND_URL: `http://127.0.0.1:${port}/rpc`,
    BACKEND_SECRET: SECRET,
    TURNSTILE_SITEKEY: 'site-key',
    TURNSTILE_SECRET: '',
  };
});
afterAll(() => backend.server.close());

describe('worker API', () => {
  it('lists children with the Turnstile site key and no private data', async () => {
    const res = await call(runtime(), 'GET', '/api/children');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as any;
    expect(body.children).toHaveLength(25);
    expect(body.turnstileSiteKey).toBe('site-key');
  });

  it('full flow: claim → status → confirm → cancel blocked after collected', async () => {
    const rt = runtime();
    const created = await call(rt, 'POST', '/api/claims', form());
    expect(created.status).toBe(201);
    const { statusToken } = (await created.json()) as any;

    const status = (await (await call(rt, 'POST', '/api/status', { statusToken })).json()) as any;
    expect(status.status).toBe('reserved');
    expect(JSON.stringify(status)).not.toContain('donor@example.com');

    const again = await call(rt, 'POST', '/api/claims', form({ phone: '0899 111 222', email: 'b@example.com' }));
    expect(again.status).toBe(409);
    expect(((await again.json()) as any).error).toBe('child_taken');

    const claim = backend.store.data.claims.find((c) => c.statusToken === statusToken)!;
    const confirmed = (await (await call(rt, 'POST', '/api/claims/confirm', { confirmToken: claim.confirmToken })).json()) as any;
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.statusToken).toBe(statusToken);

    claim.status = 'collected';
    backend.store.data.claims.find((c) => c.id === claim.id)!.status = 'collected';
    const cancel = await call(rt, 'POST', '/api/claims/cancel', { statusToken });
    expect(cancel.status).toBe(409);
  });

  it('returns field errors for invalid input', async () => {
    const res = await call(runtime(), 'POST', '/api/claims', form({ email: 'bad', childCode: 'CW-003' }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error).toBe('validation');
    expect(body.fields.email).toBe('invalid');
  });

  it('rejects the honeypot and bad JSON', async () => {
    expect((await call(runtime(), 'POST', '/api/claims', form({ website: 'spam' }))).status).toBe(400);
    expect((await call(runtime(), 'POST', '/api/status', 'not-an-object')).status).toBe(400);
  });

  it('requires Turnstile when a secret is set', async () => {
    const fakeFetch: typeof fetch = async (input, init) => {
      if (String(input).includes('turnstile')) return new Response(JSON.stringify({ success: false }));
      return fetch(input, init);
    };
    const res = await call(runtime({ fetch: fakeFetch }), 'POST', '/api/claims', form({ childCode: 'CW-005' }), {
      ...env,
      TURNSTILE_SECRET: 'secret',
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error).toBe('turnstile_failed');
  });

  it('never skips Turnstile outside local', async () => {
    const res = await call(runtime(), 'POST', '/api/claims', form({ childCode: 'CW-006' }), { ...env, ENVIRONMENT: 'production' });
    expect(((await res.json()) as any).error).toBe('turnstile_failed');
  });

  it('rate-limits claim attempts per IP', async () => {
    const rt = runtime();
    const fixed = (body: unknown) =>
      handleApi(
        new Request('http://localhost/api/claims', { method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': '1.2.3.4' } }),
        env,
        rt,
      );
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await fixed(form({ email: 'bad' }))).status);
    expect(statuses.at(-1)).toBe(429);
  });

  it('reports the backend as unavailable', async () => {
    const down = { ...env, BACKEND_URL: 'http://127.0.0.1:1/rpc' };
    const res = await call(runtime(), 'GET', '/api/children', undefined, down);
    expect(res.status).toBe(503);
    const health = await call(runtime(), 'GET', '/api/health', undefined, down);
    expect(health.status).toBe(503);
  });
});
