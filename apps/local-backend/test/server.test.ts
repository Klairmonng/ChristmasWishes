import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startLocalBackend } from '../src/server';

const SECRET = 'test-secret';
let base = '';
let backend: ReturnType<typeof startLocalBackend>;

function signed(op: string, payload: object) {
  const data = JSON.stringify({ op, payload, ts: Date.now(), nonce: randomUUID() });
  return JSON.stringify({ data, sig: createHmac('sha256', SECRET).update(data).digest('hex') });
}
const rpc = async (op: string, payload: object) =>
  (await (await fetch(`${base}/rpc`, { method: 'POST', body: signed(op, payload) })).json()) as {
    ok: boolean;
    error?: string;
    value?: any;
  };

const claimInput = (i: number) => ({
  childCode: 'CW-001',
  name: 'Тест Дарител',
  phone: `0888 00${String(1000 + i).slice(1)}`,
  email: `donor${i}@example.com`,
  municipality: 'Благоевград',
  address: 'ул. Тестова 1',
  pickupWindow: 'any',
  lang: 'bg',
  consent: true,
  consentVersion: '2026-11-25',
  idempotencyKey: `idem-${i}-${randomUUID()}`,
});

beforeAll(async () => {
  backend = startLocalBackend({ port: 0, dataFile: null, siteUrl: 'http://localhost:8787', secret: SECRET, tickMs: 0 });
  base = `http://127.0.0.1:${await backend.ready}`;
});
afterAll(() => backend.server.close());

describe('local backend', () => {
  it('serves the seeded children over signed RPC', async () => {
    const r = await rpc('listChildren', {});
    expect(r.ok).toBe(true);
    expect(r.value.children).toHaveLength(25);
  });

  it('rejects unsigned requests', async () => {
    const res = await fetch(`${base}/rpc`, { method: 'POST', body: JSON.stringify({ data: '{}', sig: 'x' }) });
    expect(await res.json()).toEqual({ ok: false, error: 'bad_signature' });
  });

  it('10 parallel claims for the same child: exactly one succeeds', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => rpc('createClaim', claimInput(i))));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => r.error === 'child_taken')).toHaveLength(9);
    expect(backend.store.data.outbox.filter((o) => o.kind === 'reserved')).toHaveLength(1);
  });

  it('admin page renders and status edits trigger notifications', async () => {
    const html = await (await fetch(`${base}/admin`)).text();
    expect(html).toContain('Local admin');
    const claim = backend.store.data.claims[0]!;
    await fetch(`${base}/admin/claims/${claim.id}`, {
      method: 'POST',
      body: new URLSearchParams({ status: 'collected', organizerNotes: '' }),
      redirect: 'manual',
    });
    expect(backend.store.data.claims[0]!.status).toBe('collected');
    expect(backend.store.data.outbox.at(-1)!.kind).toBe('collected');
  });
});
