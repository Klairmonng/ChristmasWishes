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

  it('without organizer approval: 10 parallel claims for one child, exactly one succeeds', async () => {
    backend.store.data.settings.organizerApproval = false;
    try {
      const results = await Promise.all(Array.from({ length: 10 }, (_, i) => rpc('createClaim', claimInput(i))));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => r.error === 'child_taken')).toHaveLength(9);
      expect(backend.store.data.outbox.filter((o) => o.kind === 'reserved')).toHaveLength(1);
    } finally {
      backend.store.data.settings.organizerApproval = true;
    }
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

  it('with organizer approval: offers queue by date, approving the first declines the rest', async () => {
    const s = backend.store.data.settings;
    s.emailConfirmation = false;
    try {
      for (const i of [20, 21, 22]) {
        const r = await rpc('createClaim', { ...claimInput(i), childCode: 'CW-002' });
        expect(r.ok).toBe(true);
      }
      const offers = backend.store.data.claims.filter((c) => c.childCode === 'CW-002');
      expect(offers.map((c) => c.status)).toEqual(['pending', 'pending', 'pending']);
      expect(backend.store.data.outbox.filter((o) => o.kind === 'organizer_pending')).toHaveLength(3);

      const html = await (await fetch(`${base}/admin`)).text();
      expect(html).toContain('Waiting offers (3)');
      expect(html.indexOf('donor20@')).toBeLessThan(html.indexOf('donor21@'));

      await fetch(`${base}/admin/claims/${offers[0]!.id}/approve`, { method: 'POST', redirect: 'manual' });
      const after = backend.store.data.claims.filter((c) => c.childCode === 'CW-002').map((c) => c.status);
      expect(after).toEqual(['confirmed', 'declined', 'declined']);
      const kinds = backend.store.data.outbox.map((o) => o.kind);
      expect(kinds.filter((k) => k === 'declined')).toHaveLength(2);
      expect(kinds).toContain('confirmed');
    } finally {
      s.emailConfirmation = true;
    }
  });

  it('adds a child with gift type, address and the next code for the prefix', async () => {
    backend.store.data.settings.childCodePrefix = 'BL';
    backend.store.data.settings.childAddresses = ['с. Тест 1', 'с. Тест 2'];
    const add = (o: Record<string, string>) =>
      fetch(`${base}/admin/children`, {
        method: 'POST',
        body: new URLSearchParams({ firstName: 'Тест', age: '6', category: 'book', wishBg: 'Книжка', address: 'с. Тест 1', published: 'on', ...o }),
        redirect: 'manual',
      });
    await add({ code: '' });
    await add({ code: 'cw-001' }); // already used: falls back to the next free code
    await add({ code: 'BL-010' });
    await add({ code: '' });
    const added = backend.store.data.children.slice(25);
    expect(added.map((c) => c.code)).toEqual(['BL-001', 'BL-002', 'BL-010', 'BL-011']);
    expect(added[0]).toMatchObject({ category: 'book', address: 'с. Тест 1', published: true, guardianConsent: false });
    // Addresses come from the list in Settings, like a dropdown in the Sheet.
    await add({ address: 'typed by hand' });
    expect(backend.store.data.children.at(-1)!.address).toBeUndefined();
    await fetch(`${base}/admin/children/BL-001`, {
      method: 'POST',
      body: new URLSearchParams({ firstName: 'Тест', age: '6', category: 'book', wishBg: 'Книжка', address: 'с. Тест 2' }),
      redirect: 'manual',
    });
    expect(backend.store.data.children.find((c) => c.code === 'BL-001')!.address).toBe('с. Тест 2');
    const html = await (await fetch(`${base}/admin`)).text();
    expect(html).toContain('<option value="с. Тест 2" selected>');
    // Neither the address nor the list reaches the public site.
    const r = await rpc('listChildren', {});
    expect(JSON.stringify(r.value)).not.toContain('с. Тест');
  });

  it('organizers edit an email text, preview it and go back to the built-in one', async () => {
    const post = (body: Record<string, string>) =>
      fetch(`${base}/admin/emails/confirmed`, { method: 'POST', body: new URLSearchParams(body), redirect: 'manual' });
    const html = await (await fetch(`${base}/admin`)).text();
    expect(html).toContain('Email texts');
    expect(html).toContain('name="body_bg"');

    await post({ subject_bg: 'Благодарим за {child}', body_bg: 'Нашият текст. Код {code}.' });
    expect(backend.store.data.settings.emailTexts['confirmed.bg']).toEqual({
      subject: 'Благодарим за {child}',
      body: 'Нашият текст. Код {code}.',
    });
    const preview = await (await fetch(`${base}/admin/email-preview/confirmed/bg`)).text();
    expect(preview).toContain('Нашият текст. Код CW-001.');

    await post({ reset_bg: 'on' });
    expect(backend.store.data.settings.emailTexts['confirmed.bg']).toBeUndefined();
    expect((await fetch(`${base}/admin/email-preview/nope/bg`)).status).toBe(404);
  });
});
