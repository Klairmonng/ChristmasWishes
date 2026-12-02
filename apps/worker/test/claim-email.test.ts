import { describe, expect, it } from 'vitest';
import { applyAdminAction } from '../src/admin/actions';
import { renderAdminPage } from '../src/admin/page';
import { parseBrevoEvents } from '../src/store/email-events';
import { newCore, offerPayload } from './store-helpers';

const ORG = 'org@example.org';

function setup() {
  const { core, clock } = newCore();
  core.call('createClaim', offerPayload(core, { email: 'donor@gmial.com', phone: '+359888123456' }));
  const claim = core.repo.listClaims().find((c) => c.email === 'donor@gmial.com')!;
  const save = (fields: Record<string, string>) =>
    applyAdminAction(core, `/admin/claims/${claim.id}`, new URLSearchParams({ status: claim.status, organizerNotes: '', ...fields }), ORG);
  const linksTo = (to: string) => core.outbox.recent(100).filter((o) => o.kind === 'links' && o.recipient === to);
  return { core, clock, claim, save, linksTo, get: () => core.repo.listClaims().find((c) => c.id === claim.id)! };
}

describe('organizer corrects the donor email on /admin', () => {
  it('saves the new address, sends the links there and logs who changed it, without addresses', () => {
    const { core, save, linksTo, get, claim } = setup();
    save({ email: '  Donor@Gmail.com ' });

    expect(get().email).toBe('donor@gmail.com');
    expect(linksTo('donor@gmail.com')).toHaveLength(1);
    expect(linksTo('donor@gmial.com')).toHaveLength(0);
    const audit = core.repo.listLog().find((e) => e.event === 'claim_email_by_admin')!;
    expect(audit).toMatchObject({ claimId: claim.id });
    expect(audit.detail).toContain(ORG);
    expect(audit.detail).not.toMatch(/donor@/);
  });

  it('keeps the address when the field is empty, invalid, missing or the same', () => {
    const { core, save, get } = setup();
    for (const email of ['', 'not-an-address', 'a@b', `${'x'.repeat(250)}@example.org`, 'DONOR@gmial.com ']) save({ email });
    save({});
    expect(get().email).toBe('donor@gmial.com');
    expect(core.outbox.recent(100).filter((o) => o.kind === 'links')).toHaveLength(0);
    expect(core.repo.listLog().some((e) => e.event === 'claim_email_by_admin')).toBe(false);
  });

  it('leaves anonymized claims alone', () => {
    const { core, save, get, claim } = setup();
    core.repo.updateClaim(claim.id, { anonymizedAt: new Date().toISOString(), email: '' });
    save({ email: 'donor@gmail.com' });
    expect(get().email).toBe('');
  });

  it('shows the address in a field on the Claims tab, and the bounce note goes away with the fix', async () => {
    const { core, save, claim } = setup();
    core.recordEmailEvents(parseBrevoEvents({ event: 'hard_bounce', email: 'donor@gmial.com', tags: ['reserved'] }, Date.now()));

    let page = renderAdminPage(await core.snapshot(ORG), { tab: 'claims' });
    expect(page).toContain(`action="/admin/claims/${claim.id}"`);
    expect(page).toMatch(/<input type="email" name="email" value="donor@gmial\.com"/);
    expect(page).toContain('email not delivered</span>');

    save({ email: 'donor@gmail.com' });
    page = renderAdminPage(await core.snapshot(ORG), { tab: 'claims' });
    expect(page).toMatch(/<input type="email" name="email" value="donor@gmail\.com"/);
    expect(page).not.toContain('email not delivered</span>');
  });
});
