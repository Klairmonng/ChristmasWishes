import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { tick } from '@cw/core';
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

  it('full flow with organizer approval: offers queue up, approval declines the rest', async () => {
    const rt = runtime();
    const created = await call(rt, 'POST', '/api/claims', form());
    expect(created.status).toBe(201);
    const { statusToken } = (await created.json()) as any;

    const status = (await (await call(rt, 'POST', '/api/status', { statusToken })).json()) as any;
    expect(status.status).toBe('reserved');
    expect(status.steps).toEqual(['reserved', 'pending', 'confirmed', 'collected', 'delivered']);
    expect(JSON.stringify(status)).not.toContain('donor@example.com');

    // A second donor can still offer for the same child; the same donor can't offer twice.
    const second = await call(rt, 'POST', '/api/claims', form({ phone: '0899 111 222', email: 'b@example.com' }));
    expect(second.status).toBe(201);
    const secondToken = ((await second.json()) as any).statusToken;
    const twice = await call(rt, 'POST', '/api/claims', form());
    expect(twice.status).toBe(409);
    expect(((await twice.json()) as any).error).toBe('already_applied');

    const claim = backend.store.data.claims.find((c) => c.statusToken === statusToken)!;
    const confirmed = (await (await call(rt, 'POST', '/api/claims/confirm', { confirmToken: claim.confirmToken })).json()) as any;
    expect(confirmed.status).toBe('pending');
    expect(confirmed.statusToken).toBe(statusToken);

    // Organizer approves the first offer in the Sheet; the job declines the other one.
    claim.status = 'confirmed';
    tick(backend.deps);
    const other = (await (await call(rt, 'POST', '/api/status', { statusToken: secondToken })).json()) as any;
    expect(other.status).toBe('declined');
    const list = (await (await call(runtime(), 'GET', '/api/children')).json()) as any;
    expect(list.children.find((c: any) => c.code === 'CW-002').state).toBe('taken');

    claim.status = 'collected';
    const cancel = await call(rt, 'POST', '/api/claims/cancel', { statusToken });
    expect(cancel.status).toBe(409);
  });

  it('without organizer approval each child takes only one offer', async () => {
    const s = backend.store.data.settings;
    s.organizerApproval = false;
    try {
      const rt = runtime();
      expect((await call(rt, 'POST', '/api/claims', form({ childCode: 'CW-007', phone: '0899 333 001', email: 'c1@example.com' }))).status).toBe(201);
      const again = await call(rt, 'POST', '/api/claims', form({ childCode: 'CW-007', phone: '0899 333 444', email: 'c@example.com' }));
      expect(again.status).toBe(409);
      expect(((await again.json()) as any).error).toBe('child_taken');
    } finally {
      s.organizerApproval = true;
    }
  });

  it('follows the field settings: email switched off skips the email link', async () => {
    const s = backend.store.data.settings;
    const before = s.fields;
    s.fields = { ...before, email: 'off', notes: 'off' };
    try {
      const rt = runtime();
      const list = (await (await call(rt, 'GET', '/api/children')).json()) as any;
      expect(list.campaign.fields.email).toBe('off');
      expect(list.campaign.emailConfirmation).toBe(false);
      const res = await call(rt, 'POST', '/api/claims', form({ childCode: 'CW-008', email: '', phone: '0877 555 666' }));
      expect(res.status).toBe(201);
      const { statusToken } = (await res.json()) as any;
      const st = (await (await call(rt, 'POST', '/api/status', { statusToken })).json()) as any;
      expect(st.status).toBe('pending');
      const claim = backend.store.data.claims.find((c) => c.statusToken === statusToken)!;
      expect(claim.email).toBe('');
      expect(claim.confirmToken).toBe('');
    } finally {
      s.fields = before;
    }
  });

  it('drops cached settings when the backend requires a field the cache says is off', async () => {
    const s = backend.store.data.settings;
    const before = s.fields;
    try {
      const rt = runtime();
      s.fields = { ...before, address: 'off' };
      await call(rt, 'GET', '/api/children'); // cached with the address switched off
      s.fields = before; // organizers switch it back on
      const body = form({ childCode: 'CW-009', address: '', phone: '0899 555 001', email: 'e1@example.com' });
      const res = await call(rt, 'POST', '/api/claims', body);
      expect(res.status).toBe(400);
      expect(((await res.json()) as any).fields.address).toBe('required');
      const list = (await (await call(rt, 'GET', '/api/children')).json()) as any;
      expect(list.campaign.fields.address).toBe('required');
    } finally {
      s.fields = before;
    }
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

  it('logs why Turnstile failed, without the secret', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fakeFetch: typeof fetch = async (input, init) => {
      if (String(input).includes('turnstile')) return new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-secret'] }));
      return fetch(input, init);
    };
    await call(runtime({ fetch: fakeFetch }), 'POST', '/api/claims', form({ childCode: 'CW-007' }), { ...env, TURNSTILE_SECRET: 'wrong-secret' });
    await call(runtime(), 'POST', '/api/claims', form({ childCode: 'CW-007', turnstileToken: '' }), { ...env, TURNSTILE_SECRET: 'wrong-secret' });
    const logged = warn.mock.calls.map((c) => c.join(' ')).join(' | ');
    warn.mockRestore();
    expect(logged).toContain('invalid-input-secret');
    expect(logged).toContain('no token from the form');
    expect(logged).not.toContain('wrong-secret');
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
