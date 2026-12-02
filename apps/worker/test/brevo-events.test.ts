import { describe, expect, it } from 'vitest';
import { adminHref, parseAdminView, renderAdminPage } from '../src/admin/page';
import { claimsCsv } from '../src/admin/csv';
import { BREVO_EVENTS_PATH, handleBrevoEvents } from '../src/brevo-events';
import type { Env } from '../src/env';
import { parseBrevoEvents } from '../src/store/email-events';
import { newCore, offerPayload } from './store-helpers';

const SECRET = 'a-long-webhook-secret-123';
const env = (over: Partial<Env> = {}) => ({ ENVIRONMENT: 'production', BACKEND: 'do', BREVO_WEBHOOK_SECRET: SECRET, ...over }) as Env;
const NOW = Date.UTC(2026, 11, 1, 9, 0, 0);

const bounce = (over: Record<string, unknown> = {}) => ({
  event: 'hard_bounce',
  email: 'Donor@Example.org',
  id: 123,
  date: '2026-12-01 10:00:00',
  ts_event: NOW / 1000 - 60,
  'message-id': '<abc@smtp-relay.mailin.fr>',
  tags: ['confirmed'],
  reason: 'unknown user donor@example.org',
  ...over,
});

const post = (body: unknown, auth?: string) =>
  new Request(`https://wishes.example.org${BREVO_EVENTS_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify(body),
  });
const basic = (user: string, pass: string) => `Basic ${btoa(`${user}:${pass}`)}`;

describe('parseBrevoEvents', () => {
  it('keeps bounce-like events with their kind and time, drops the rest', () => {
    const out = parseBrevoEvents(
      [
        bounce(),
        bounce({ event: 'delivered' }),
        bounce({ event: 'soft_bounce', tags: undefined, tag: '["reserved"]' }),
        bounce({ event: 'blocked', email: 'not an address' }),
        'junk',
      ],
      NOW,
    );
    expect(out).toEqual([
      { email: 'Donor@Example.org', event: 'hard_bounce', kind: 'confirmed', reason: 'unknown user donor@example.org', at: new Date(NOW - 60_000).toISOString() },
      expect.objectContaining({ event: 'soft_bounce', kind: 'reserved' }),
    ]);
  });

  it('uses the time it arrived when Brevo gives none or a strange one', () => {
    expect(parseBrevoEvents(bounce({ ts_event: 1 }), NOW)[0]!.at).toBe(new Date(NOW).toISOString());
  });
});

describe('Brevo webhook endpoint', () => {
  const store = () => {
    const { core } = newCore();
    return { core, store: () => core };
  };

  it('is off without a long enough secret or without the Cloudflare backend', async () => {
    const { store: s } = store();
    for (const e of [env({ BREVO_WEBHOOK_SECRET: '' }), env({ BREVO_WEBHOOK_SECRET: 'short' }), env({ BACKEND: '' })]) {
      expect((await handleBrevoEvents(post(bounce(), `Bearer ${SECRET}`), e, s, NOW)).status).toBe(404);
    }
  });

  it('refuses a wrong or missing secret and anything but POST', async () => {
    const { core, store: s } = store();
    expect((await handleBrevoEvents(post(bounce()), env(), s, NOW)).status).toBe(401);
    expect((await handleBrevoEvents(post(bounce(), `Bearer ${SECRET}x`), env(), s, NOW)).status).toBe(401);
    expect((await handleBrevoEvents(post(bounce(), basic('brevo', 'nope')), env(), s, NOW)).status).toBe(401);
    const get = new Request(`https://wishes.example.org${BREVO_EVENTS_PATH}`, { headers: { Authorization: `Bearer ${SECRET}` } });
    expect((await handleBrevoEvents(get, env(), s, NOW)).status).toBe(405);
    expect(core.emailEvents.recent(10)).toHaveLength(0);
  });

  it('accepts the secret as Basic auth (in the URL) or as a bearer token, and stores each event once', async () => {
    const { core, store: s } = store();
    const r1 = await handleBrevoEvents(post(bounce(), basic('brevo', SECRET)), env(), s, NOW);
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({ ok: true, stored: 1 });
    const r2 = await handleBrevoEvents(post(bounce(), `Bearer ${SECRET}`), env(), s, NOW);
    expect(await r2.json()).toEqual({ ok: true, stored: 0 });
    expect(core.emailEvents.recent(10)).toEqual([expect.objectContaining({ email: 'donor@example.org', event: 'hard_bounce', kind: 'confirmed' })]);

    const delivered = await handleBrevoEvents(post(bounce({ event: 'delivered' }), `Bearer ${SECRET}`), env(), s, NOW);
    expect(await delivered.json()).toEqual({ ok: true, stored: 0 });
    expect((await handleBrevoEvents(post('{'), env(), s, NOW)).status).toBe(401);
  });

  it('accepts the secret as the last part of the URL, the form Brevo\'s webhook page takes', async () => {
    const { core, store: s } = store();
    const at = (path: string) =>
      new Request(`https://wishes.example.org${path}`, { method: 'POST', headers: { Authorization: `Bearer ${SECRET}` }, body: JSON.stringify(bounce()) });
    // A wrong secret in the path is refused even with the right header.
    expect((await handleBrevoEvents(at(`${BREVO_EVENTS_PATH}/wrong-secret-0000000`), env(), s, NOW)).status).toBe(401);
    const ok = await handleBrevoEvents(at(`${BREVO_EVENTS_PATH}/${SECRET}/`).clone(), env(), s, NOW);
    expect(ok.status).toBe(200);
    const plain = new Request(`https://wishes.example.org${BREVO_EVENTS_PATH}/${SECRET}`, { method: 'POST', body: JSON.stringify(bounce({ event: 'soft_bounce' })) });
    expect(await (await handleBrevoEvents(plain, env(), s, NOW)).json()).toEqual({ ok: true, stored: 1 });
    expect(core.emailEvents.recent(10)).toHaveLength(2);
  });

  it('answers 503 when the store is down, so Brevo tries again', async () => {
    const broken = () => ({
      recordEmailEvents: () => {
        throw new Error('down');
      },
    });
    expect((await handleBrevoEvents(post(bounce(), `Bearer ${SECRET}`), env(), broken, NOW)).status).toBe(503);
  });
});

describe('bounces on /admin', () => {
  it('marks the claim, filters by it, lists it on the Emails tab and in the CSV; the log has no address', async () => {
    const { core } = newCore({}, {}, {});
    core.call('createClaim', offerPayload(core, { email: 'donor@example.org', phone: '+359888123456' }));
    core.call('createClaim', offerPayload(core, { email: 'fine@example.org' }));
    const claim = core.repo.listClaims().find((c) => c.email === 'donor@example.org')!;
    expect(core.recordEmailEvents(parseBrevoEvents(bounce(), NOW))).toBe(1);

    const log = core.repo.listLog().find((e) => e.event === 'email_bounced')!;
    expect(log).toMatchObject({ level: 'warn', claimId: claim.id });
    expect(log.detail).toContain('hard_bounce confirmed');
    expect(log.detail).not.toContain('donor@example.org');

    const snap = await core.snapshot('org@example.org');
    const claimsPage = renderAdminPage(snap, { tab: 'claims' });
    expect(claimsPage.match(/email not delivered<\/span>/g)).toHaveLength(1);
    expect(claimsPage).toContain('email not delivered (1)');

    const filtered = renderAdminPage(snap, parseAdminView(new URLSearchParams('tab=claims&problem=bounced')));
    expect(filtered).toContain('donor@example.org');
    expect(filtered).not.toContain('fine@example.org');
    expect(adminHref({ tab: 'claims', bounced: true })).toBe('/admin?tab=claims&problem=bounced');

    const emails = renderAdminPage(snap, { tab: 'outbox' });
    expect(emails).toContain('Not delivered (reported by Brevo)');
    expect(emails).toContain('hard bounce: the address does not exist');
    expect(emails).toContain(`${claim.id} · ${claim.childCode}`);

    const csv = claimsCsv(snap);
    expect(csv.split('\r\n')[0]).toContain('email_not_delivered');
    expect(csv).toContain('hard_bounce confirmed');
  });

  it('removes bounces with the data deletion and after 60 days', () => {
    const { core } = newCore();
    core.recordEmailEvents(parseBrevoEvents(bounce(), NOW));
    core.emailEvents.prune(NOW + 59 * 86_400_000);
    expect(core.emailEvents.recent(10)).toHaveLength(1);
    core.emailEvents.prune(NOW + 1000, new Date(NOW + 500).toISOString());
    expect(core.emailEvents.recent(10)).toHaveLength(0);
    core.recordEmailEvents(parseBrevoEvents(bounce(), NOW));
    core.emailEvents.prune(NOW + 61 * 86_400_000);
    expect(core.emailEvents.recent(10)).toHaveLength(0);
  });
});
