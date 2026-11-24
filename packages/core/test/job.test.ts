import { describe, expect, it } from 'vitest';
import { confirmClaim, createClaim, listChildren, MAX_NOTIFY_ATTEMPTS, tick, validateClaimInput, type Deps } from '../src';
import { DAY, HOUR, input, makeDeps, START } from './helpers';

function claim(deps: Deps, overrides: Record<string, unknown> = {}) {
  const v = validateClaimInput(input(overrides), deps.repo.getSettings());
  if (!v.ok) throw new Error(JSON.stringify(v));
  const r = createClaim(deps, v.value);
  if (!r.ok) throw new Error(r.error);
  return r.value.statusToken;
}

describe('tick', () => {
  it('expires unconfirmed reservations, notifies and anonymizes', () => {
    const t = makeDeps();
    claim(t.deps);
    t.advance(23 * HOUR);
    expect(tick(t.deps).expired).toBe(0);
    t.advance(2 * HOUR);
    const r = tick(t.deps);
    expect(r.expired).toBe(1);
    const c = t.data.claims[0]!;
    expect(c.status).toBe('expired');
    expect(t.emails.at(-1)!.kind).toBe('expired');
    expect(c.email).toBe('');
    expect(listChildren(t.deps).stats.available).toBe(2);
  });

  it('picks up status changes made by organizers in the Sheet', () => {
    const t = makeDeps();
    claim(t.deps);
    confirmClaim(t.deps, t.data.claims[0]!.confirmToken);
    t.data.claims[0]!.status = 'collected'; // organizer edit
    t.advance(HOUR);
    const r = tick(t.deps);
    expect(r.synced).toBe(1);
    expect(r.notified).toBe(1);
    expect(t.data.claims[0]!.collectedAt).toBe(new Date(START + HOUR).toISOString());
    expect(t.emails.at(-1)!.kind).toBe('collected');
    // delivered → email + SMS
    t.data.claims[0]!.status = 'delivered';
    tick(t.deps);
    expect(t.emails.at(-1)!.kind).toBe('delivered');
    expect(t.sms.at(-1)!.kind).toBe('delivered');
    // nothing sent twice
    const count = t.emails.length;
    tick(t.deps);
    expect(t.emails.length).toBe(count);
  });

  it('retries failed emails, then gives up with an error log', () => {
    const t = makeDeps();
    t.ctl.failEmail = true;
    claim(t.deps);
    for (let i = 0; i < MAX_NOTIFY_ATTEMPTS + 2; i++) tick(t.deps);
    const c = t.data.claims[0]!;
    expect(c.notifyAttempts).toBe(MAX_NOTIFY_ATTEMPTS);
    expect(t.data.log.some((l) => l.level === 'error' && l.event === 'email_failed')).toBe(true);
    // a new organizer status resets attempts
    t.ctl.failEmail = false;
    c.status = 'confirmed';
    tick(t.deps);
    expect(t.emails.map((e) => e.kind)).toEqual(['confirmed', 'organizer_confirmed']);
  });

  it('sends one reminder in the window before the deadline', () => {
    const t = makeDeps({ deadline: '2026-12-15', reminderDaysBeforeDeadline: 3 });
    claim(t.deps);
    confirmClaim(t.deps, t.data.claims[0]!.confirmToken);
    tick(t.deps);
    expect(t.emails.filter((e) => e.kind === 'reminder')).toHaveLength(0);
    t.setNow(Date.parse('2026-12-13T09:00:00Z'));
    tick(t.deps);
    tick(t.deps);
    expect(t.emails.filter((e) => e.kind === 'reminder')).toHaveLength(1);
  });

  it('resends links when organizers tick the checkbox', () => {
    const t = makeDeps();
    claim(t.deps);
    t.data.claims[0]!.resendLinks = true;
    expect(tick(t.deps).resent).toBe(1);
    expect(t.emails.at(-1)!.kind).toBe('links');
    expect(t.data.claims[0]!.resendLinks).toBe(false);
  });

  it('anonymizes everything on the deletion date', () => {
    const t = makeDeps({ dataDeletionDate: '2027-01-31' });
    claim(t.deps);
    confirmClaim(t.deps, t.data.claims[0]!.confirmToken);
    t.setNow(Date.parse('2027-01-30T12:00:00Z'));
    expect(tick(t.deps).anonymized).toBe(0);
    t.setNow(Date.parse('2027-01-31T08:00:00Z'));
    expect(tick(t.deps).anonymized).toBe(1);
    const c = t.data.claims[0]!;
    expect([c.donorName, c.phone, c.email, c.address]).toEqual(['', '', '', '']);
    expect(c.status).toBe('confirmed'); // stats kept
  });

  it('sends a daily error digest to organizers', () => {
    const t = makeDeps();
    tick(t.deps); // sets the baseline
    t.data.log.push({ at: new Date(START + HOUR).toISOString(), level: 'error', event: 'sms_failed', claimId: 'C-1' });
    t.advance(2 * HOUR);
    expect(tick(t.deps).digestSent).toBe(false);
    t.advance(DAY);
    expect(tick(t.deps).digestSent).toBe(true);
    expect(t.emails.at(-1)!.to).toBe('org@example.org');
    expect(t.emails.at(-1)!.text).toContain('sms_failed');
  });
});
