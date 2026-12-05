import { describe, expect, it } from 'vitest';
import { EMAIL_PLACEHOLDER_GUIDE } from '@cw/core';
import { applyAdminAction } from '../src/admin/actions';
import { claimsCsv } from '../src/admin/csv';
import { ADMIN_TABS, adminHref, adminRedirect, parseAdminView, renderAdminPage } from '../src/admin/page';
import { redactContacts } from '../src/store/core';
import type { OutboxRow } from '../src/store/outbox';
import { newCore, offerPayload } from './store-helpers';

type Sent = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

function fakeBrevo(status = 201, reply = '{}') {
  const sent: Sent[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(reply, { status });
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
}

const rows = (core: ReturnType<typeof newCore>['core']) => core.outbox.recent(100) as OutboxRow[];

describe('StoreCore: offers, outbox and Brevo', () => {
  it('queues the donor email, sends the Brevo payload, then keeps only a shortened address', async () => {
    const { core } = newCore();
    const r = core.call('createClaim', offerPayload(core, { email: 'donor@example.org' }));
    expect(r.ok).toBe(true);
    const queued = rows(core).find((o) => o.recipient === 'donor@example.org')!;
    expect(queued).toMatchObject({ status: 'queued', channel: 'email', kind: 'reserved' });

    const brevo = fakeBrevo();
    await core.deliver(brevo.fetchFn);
    const toDonor = brevo.sent.find((s) => (s.body.to as { email: string }[])[0]!.email === 'donor@example.org')!;
    expect(toDonor.url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(toDonor.headers['api-key']).toBe('test-brevo-key');
    expect(toDonor.body).toMatchObject({ sender: { email: 'noreply@example.org' }, tags: ['reserved'] });
    expect(String(toDonor.body.htmlContent)).toContain('https://wishes.example.org');

    const after = core.outbox.get(queued.id)!;
    expect(after).toMatchObject({ status: 'sent', recipient: 'd***@example.org', html: '', body: '' });
    expect(core.outboxContent(queued.id)).toBeNull();
  });

  it('backs off after a failed send and keeps no contact details in the log', async () => {
    const { core, clock } = newCore();
    core.call('createClaim', offerPayload(core, { email: 'donor@example.org' }));
    const brevo = fakeBrevo(400, '{"message":"invalid email donor@example.org or +359 888 123 456"}');
    await core.deliver(brevo.fetchFn);

    const row = rows(core).find((o) => o.recipient === 'donor@example.org')!;
    expect(row).toMatchObject({ status: 'queued', attempts: 1, next_at: clock.now + 60_000 });
    expect(row.last_error).not.toContain('donor@example.org');
    expect(row.last_error).not.toContain('888');
    const logged = core.repo.listLog().filter((e) => e.event === 'email_send_failed');
    expect(logged.length).toBeGreaterThan(0);
    for (const e of logged) expect(e.detail).not.toMatch(/donor@example\.org|888 123/);
  });

  it('sends nothing outside EMAIL_ALLOWLIST', () => {
    const { core } = newCore({}, { emailAllowlist: ['@test.example'] });
    core.call('createClaim', offerPayload(core, { email: 'donor@example.org' }));
    expect(rows(core).some((o) => o.recipient === 'donor@example.org')).toBe(false);
    expect(core.repo.listLog().some((e) => e.event === 'email_skipped')).toBe(true);
  });
});

describe('StoreCore: CSRF tokens', () => {
  it('accepts the token for the same organizer for up to two days, nothing else', async () => {
    const { core, clock } = newCore();
    const token = await core.csrfToken('org@example.org');
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(await core.checkCsrf('org@example.org', token)).toBe(true);
    expect(await core.checkCsrf('other@example.org', token)).toBe(false);
    expect(await core.checkCsrf('org@example.org', token.toUpperCase())).toBe(false);
    expect(await core.checkCsrf('org@example.org', '')).toBe(false);
    expect(await core.checkCsrf('org@example.org', ['x'])).toBe(false);

    clock.now += 2 * 86_400_000;
    expect(await core.checkCsrf('org@example.org', token)).toBe(true);
    clock.now += 86_400_000;
    expect(await core.checkCsrf('org@example.org', token)).toBe(false);
  });

  it('keeps one random key per store', async () => {
    const a = newCore().core;
    const b = newCore().core;
    expect(await a.csrfToken('org@example.org')).not.toBe(await b.csrfToken('org@example.org'));
  });
});

describe('admin actions', () => {
  it('approving one offer declines the other and writes who did it', async () => {
    const { core } = newCore();
    const code = core.repo.listChildren()[0]!.code;
    core.call('createClaim', offerPayload(core, { childCode: code }));
    core.call('createClaim', offerPayload(core, { childCode: code }));
    const [first, second] = core.repo.listClaims().filter((c) => c.childCode === code);

    expect(applyAdminAction(core, `/admin/claims/${first!.id}/approve`, new URLSearchParams(), 'org@example.org')).toBe('queue');
    const after = new Map(core.repo.listClaims().map((c) => [c.id, c.status]));
    expect(after.get(first!.id)).toBe('confirmed');
    expect(after.get(second!.id)).toBe('declined');

    const snap = await core.snapshot('org@example.org', { log: 'changes' });
    expect(snap.log[0]).toMatchObject({ event: 'claim_status_by_admin', claimId: first!.id });
    expect(snap.log[0]!.detail).toContain('org@example.org');
  });

  it('ignores the test tools outside local testing', () => {
    const { core } = newCore();
    core.call('createClaim', offerPayload(core));
    const before = JSON.stringify([core.repo.listChildren(), core.repo.listClaims(), core.outbox.recent(100)]);
    applyAdminAction(core, '/admin/clock', new URLSearchParams({ add: '72' }), 'org@example.org');
    applyAdminAction(core, '/admin/test-data', new URLSearchParams(), 'org@example.org');
    applyAdminAction(core, '/admin/delete-all', new URLSearchParams({ confirm: 'on' }), 'org@example.org');
    expect(core.clockOffsetMs()).toBe(0);
    expect(core.repo.getMeta('clockOffsetMs')).toBeUndefined();
    expect(JSON.stringify([core.repo.listChildren(), core.repo.listClaims(), core.outbox.recent(100)])).toBe(before);
    expect(() => core.deleteAllLocalData()).toThrow();
  });

  it('cuts very long values', () => {
    const { core } = newCore();
    const form = new URLSearchParams({ firstName: 'Ана', wishBg: 'x'.repeat(50_000), age: '6', category: 'toy' });
    applyAdminAction(core, '/admin/children', form, 'org@example.org');
    const added = core.repo.listChildren().at(-1)!;
    expect(added.firstName).toBe('Ана');
    expect(added.wish.bg.length).toBe(500);
  });

  it('never stores a negative age or highest age', () => {
    const { core } = newCore();
    const add = (age: string) => {
      applyAdminAction(core, '/admin/children', new URLSearchParams({ firstName: 'Ана', wishBg: 'Кукла', age, category: 'toy' }), 'org@example.org');
      return core.repo.listChildren().at(-1)!;
    };
    expect(add('-3').age).toBe(1);
    expect(add('-0.5').age).toBe(1);
    const child = add('7');
    const edit = (age: string) =>
      applyAdminAction(core, `/admin/children/${child.code}`, new URLSearchParams({ firstName: 'Ана', wishBg: 'Кукла', age, category: 'toy' }), 'org@example.org');
    edit('-4');
    expect(core.repo.listChildren().find((c) => c.code === child.code)!.age).toBe(7);

    const maxBefore = core.repo.getSettings().maxAge;
    applyAdminAction(core, '/admin/settings', new URLSearchParams({ maxAge: '-10' }), 'org@example.org');
    expect(core.repo.getSettings().maxAge).toBe(maxBefore);
  });

  it('does nothing for unknown claims, children or paths', () => {
    const { core } = newCore();
    const before = JSON.stringify([core.repo.listChildren(), core.repo.listClaims(), core.repo.getSettings()]);
    for (const path of ['/admin/claims/C-NOPE/approve', '/admin/children/XX-999', '/admin/nothing', '/admin/emails/../settings']) {
      applyAdminAction(core, path, new URLSearchParams({ status: 'delivered', campaignOpen: '' }), 'org@example.org');
    }
    expect(JSON.stringify([core.repo.listChildren(), core.repo.listClaims(), core.repo.getSettings()])).toBe(before);
  });
});

describe('CSV export', () => {
  it('neutralizes formulas, leaves out the secret tokens and is written to the audit log', async () => {
    const { core } = newCore();
    core.call('createClaim', offerPayload(core, { notes: '=HYPERLINK("http://evil.example","click")' }));
    const snap = await core.snapshot('org@example.org', { exported: 'claims', log: 'changes' });
    const csv = claimsCsv(snap);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"",""click"")"`);
    const claim = core.repo.listClaims()[0]!;
    expect(csv).not.toContain(claim.statusToken);
    if (claim.confirmToken) expect(csv).not.toContain(claim.confirmToken);
    expect(snap.log[0]).toMatchObject({ event: 'data_exported' });
    expect(snap.log[0]!.detail).toContain('claims.csv (org@example.org)');
  });

  it('still logs downloads asked for the old way (Worker and store on different versions during a deploy)', async () => {
    const { core } = newCore();
    await core.snapshot('org@example.org', 'children');
    expect(core.repo.listLog().at(-1)).toMatchObject({ event: 'data_exported', detail: 'children.csv (org@example.org)' });
    const before = core.repo.listLog().length;
    await core.snapshot('org@example.org', null);
    await core.snapshot('org@example.org', 'secrets' as never);
    expect(core.repo.listLog().length).toBe(before);
  });
});

describe('local testing data', () => {
  it('a new store starts without children, also on this computer', async () => {
    const { core } = newCore({ localTools: true }, {}, { seed: false });
    expect(core.repo.listChildren()).toEqual([]);
    const snap = await core.snapshot('local');
    expect(renderAdminPage(snap, { tab: 'children' })).toContain('No children yet.');
    expect(renderAdminPage(snap, { tab: 'tools' })).toContain('Add test children</button>');
  });

  it('"Delete all data on this computer" empties the store, only when ticked', async () => {
    const { core } = newCore({ localTools: true });
    core.repo.updateSettings({ organizerName: 'Test organizers' });
    core.call('createClaim', offerPayload(core));
    const token = await core.csrfToken('local');

    applyAdminAction(core, '/admin/delete-all', new URLSearchParams(), 'local');
    expect(core.repo.listChildren().length).toBeGreaterThan(0);

    applyAdminAction(core, '/admin/delete-all', new URLSearchParams({ confirm: 'on' }), 'local');
    expect(core.repo.listChildren()).toEqual([]);
    expect(core.repo.listClaims()).toEqual([]);
    expect(core.outbox.recent(100)).toEqual([]);
    expect(core.repo.listLog()).toEqual([]);
    expect(core.repo.getSettings().organizerName).toBe('');
    // The admin page that is still open keeps working.
    expect(await core.checkCsrf('local', token)).toBe(true);
  });

  it('shows a Sign out link to organizers signed in with Access, not on this computer', async () => {
    const { core } = newCore();
    expect(renderAdminPage(await core.snapshot('org@example.org'))).toContain('href="/cdn-cgi/access/logout"');
    expect(renderAdminPage(await core.snapshot('local'))).not.toContain('/cdn-cgi/access/logout');
  });
});

describe('admin tabs', () => {
  const q = (s: string) => new URLSearchParams(s);

  it('reads only known tabs and filters from the query string', () => {
    expect(parseAdminView(q(''))).toEqual({ tab: 'claims' });
    expect(parseAdminView(q('tab=queue'))).toEqual({ tab: 'queue' });
    expect(parseAdminView(q('tab=claims&status=confirmed'))).toEqual({ tab: 'claims', status: 'confirmed' });
    expect(parseAdminView(q('tab=log&log=all'))).toEqual({ tab: 'log', log: 'all' });
    expect(parseAdminView(q('tab=log&log=changes'))).toEqual({ tab: 'log', log: 'changes' });
    expect(parseAdminView(q('tab=log&log=problems'))).toEqual({ tab: 'log' });
    // Unknown values, and filters that belong to another tab, are dropped.
    expect(parseAdminView(q('tab=%3Cscript%3E&status=nope&log=x'))).toEqual({ tab: 'claims' });
    expect(parseAdminView(q('tab=claims&status=%22%3E%3Cb%3E'))).toEqual({ tab: 'claims' });
    expect(parseAdminView(q('tab=queue&status=confirmed&log=all'))).toEqual({ tab: 'queue' });
    expect(parseAdminView(q('tab=log&status=confirmed'))).toEqual({ tab: 'log' });
  });

  it('builds links and redirects that keep the claims filter only on the claims tab', () => {
    expect(adminHref({ tab: 'claims', status: 'pending' })).toBe('/admin?tab=claims&status=pending');
    expect(adminHref({ tab: 'log', log: 'all' })).toBe('/admin?tab=log&log=all');
    expect(adminHref({ tab: 'log', log: 'problems' })).toBe('/admin?tab=log');
    expect(adminRedirect('claims', q('status=confirmed'))).toBe('/admin?tab=claims&status=confirmed');
    expect(adminRedirect('queue', q('status=confirmed'))).toBe('/admin?tab=queue');
    expect(adminRedirect('claims', q('status=bogus&tab=log'))).toBe('/admin?tab=claims');
    expect(adminRedirect('nothing', q(''))).toBe('/admin?tab=claims');
  });

  it('shows a tab bar and only the active section', async () => {
    const { core } = newCore();
    core.call('createClaim', offerPayload(core));
    const snap = await core.snapshot('org@example.org');
    for (const tab of ADMIN_TABS) {
      const html = renderAdminPage(snap, { tab });
      expect(html.match(/<section id="[a-z]+"/g), tab).toEqual([`<section id="${tab}"`]);
      expect(html).toContain(`<a href="/admin?tab=${tab}" aria-current="page">`);
      for (const other of ADMIN_TABS) expect(html).toContain(`href="/admin?tab=${other}"`);
      // The page stays script-free (the CSP allows none), so tabs are plain links.
      expect(html).not.toMatch(/<script|onclick|onsubmit/i);
    }
    expect(renderAdminPage(snap)).toContain('<section id="claims"');
  });

  it('filters claims by status and keeps the filter on the save form', async () => {
    const { core } = newCore();
    core.call('createClaim', offerPayload(core));
    core.call('createClaim', offerPayload(core, { childCode: core.repo.listChildren()[1]!.code }));
    const [a, b] = core.repo.listClaims();
    core.repo.updateClaim(b!.id, { status: 'delivered' });
    const snap = await core.snapshot('org@example.org');

    const all = renderAdminPage(snap, { tab: 'claims' });
    expect(all).toContain(`action="/admin/claims/${a!.id}"`);
    expect(all).toContain(`action="/admin/claims/${b!.id}"`);

    const delivered = renderAdminPage(snap, { tab: 'claims', status: 'delivered' });
    expect(delivered).not.toContain(`/admin/claims/${a!.id}`);
    expect(delivered).toContain(`action="/admin/claims/${b!.id}?status=delivered"`);
    expect(delivered).toContain('<a href="/admin?tab=claims&amp;status=delivered" aria-current="page">delivered (1)</a>');
    expect(delivered).toContain('Claims (1 delivered of 2)');
    expect(renderAdminPage(snap, { tab: 'claims', status: 'shipped' })).toContain('No claims with this status.');
  });

  it('log tab: warnings and errors by default, everything or organizer changes on request, newest first', async () => {
    const { core } = newCore();
    const at = (m: number) => new Date(Date.UTC(2026, 11, 1, 8, m)).toISOString();
    core.repo.log({ at: at(1), level: 'warn', event: 'first_warning', detail: '<b>not html</b>' });
    core.repo.log({ at: at(2), level: 'info', event: 'just_info' });
    core.repo.log({ at: at(3), level: 'error', event: 'second_error' });
    applyAdminAction(core, '/admin/settings', new URLSearchParams({ deadline: '2026-12-20' }), 'org@example.org');

    const problems = await core.snapshot('org@example.org', { log: 'problems' });
    expect(problems.log.map((e) => e.event)).toEqual(['second_error', 'first_warning']);
    expect(problems.logCounts).toEqual({ problems: 2, changes: 1, all: 4 });
    const html = renderAdminPage(problems, { tab: 'log' });
    expect(html).toContain('<a href="/admin?tab=log" aria-current="page">Warnings and errors (2)</a>');
    expect(html).toContain('<a href="/admin?tab=log&amp;log=all">Everything (4)</a>');
    expect(html).toContain('&lt;b&gt;not html&lt;/b&gt;');
    expect(html).not.toContain('just_info');
    expect(html.indexOf('second_error')).toBeLessThan(html.indexOf('first_warning'));
    // The tab bar shows how many warnings and errors there are, on every tab.
    expect(renderAdminPage(problems, { tab: 'settings' })).toContain('<span class="alert" title="warnings and errors">2</span>');

    const all = await core.snapshot('org@example.org', { log: 'all' });
    expect(all.log.map((e) => e.event)).toEqual(['settings_changed', 'second_error', 'just_info', 'first_warning']);
    expect(renderAdminPage(all, { tab: 'log', log: 'all' })).toContain('<a href="/admin?tab=log&amp;log=all" aria-current="page">');

    const changes = await core.snapshot('org@example.org', { log: 'changes' });
    expect(changes.log.map((e) => e.event)).toEqual(['settings_changed']);

    // Other tabs don't load log lines; an unknown value loads none.
    expect((await core.snapshot('org@example.org')).log).toEqual([]);
    expect((await core.snapshot('org@example.org', { log: 'x' as never })).log).toEqual([]);
  });

  it('log tab "Everything" shows no donor details, even after a failed send that repeats the address', async () => {
    const { core } = newCore();
    const offer = offerPayload(core, { name: 'Мария Тестова' });
    core.call('createClaim', offer);
    const id = core.repo.listClaims()[0]!.id;
    applyAdminAction(core, `/admin/claims/${id}/approve`, new URLSearchParams(), 'org@example.org');
    const { fetchFn } = fakeBrevo(400, `{"message":"invalid email ${offer.email} for ${offer.phone}"}`);
    await core.deliver(fetchFn);

    const snap = await core.snapshot('org@example.org', { log: 'all' });
    expect(snap.log.map((e) => e.event)).toEqual(expect.arrayContaining(['claim_created', 'claim_status_by_admin', 'email_send_failed']));
    const html = renderAdminPage({ ...snap, claims: [], outbox: [] }, { tab: 'log', log: 'all' });
    for (const secret of [offer.email, offer.phone, offer.name, offer.address]) expect(html).not.toContain(secret);
  });

  it('puts long lists in scroll boxes with a header row that stays in view', async () => {
    const { core } = newCore();
    core.call('createClaim', offerPayload(core));
    const snap = await core.snapshot('org@example.org', { log: 'all' });
    for (const tab of ['claims', 'queue', 'children', 'outbox', 'log'] as const) {
      expect(renderAdminPage(snap, { tab }), tab).toMatch(/<div class="scroll"><table>(<thead>|<tbody>)/);
    }
  });
});

describe('placeholder guide on /admin', () => {
  it('shows every placeholder with examples from the current Settings', async () => {
    const { core } = newCore();
    core.repo.updateSettings({ handoffModes: ['pickup', 'dropoff'], deadline: '2026-12-15' });
    const html = renderAdminPage(await core.snapshot('org@example.org'), { tab: 'emails' });
    const guide = html.split('id="placeholders"')[1]!.split('</details>')[0]!;
    for (const key of Object.keys(EMAIL_PLACEHOLDER_GUIDE)) expect(guide, key).toContain(`<code>{${key}}</code>`);

    const child = core.repo.listChildren()[0]!;
    expect(guide).toContain(`<td>${child.firstName}</td>`);
    expect(guide).toContain('15 декември');
    expect(guide).toContain('15 December');
    // One sentence per handoff mode that is switched on.
    expect(guide).toMatch(/pickup: [^<]+<br>dropoff: /);
    // The worked example is filled in.
    expect(guide).toContain(`Подаръкът за ${child.firstName} (${child.age} г.) трябва да е готов до 15 декември.`);
  });
});

describe('redactContacts', () => {
  it('removes email addresses and phone numbers, keeps the rest', () => {
    expect(redactContacts('Brevo email 400: bad address "a.b+c@ex-ample.bg" for +359 888 123 456')).toBe(
      'Brevo email 400: bad address "[address]" for [number]',
    );
    expect(redactContacts('timeout after 10000 ms')).toBe('timeout after 10000 ms');
  });
});
