import { describe, expect, it } from 'vitest';
import {
  confirmClaim,
  createClaim,
  DEFAULT_FIELDS,
  getStatus,
  listChildren,
  tick,
  validateClaimInput,
  type Deps,
  type FormFields,
} from '../src';
import { DAY, input, makeDeps } from './helpers';

function claim(deps: Deps, overrides: Record<string, unknown> = {}) {
  const v = validateClaimInput(input(overrides), deps.repo.getSettings());
  if (!v.ok) throw new Error(JSON.stringify(v));
  return createClaim(deps, v.value);
}

const donor = (i: number) => ({ phone: `0888 100 00${i}`, email: `donor${i}@example.com` });

describe('organizer approval', () => {
  it('lets several donors offer for one child, oldest first', () => {
    const t = makeDeps({ organizerApproval: true, emailConfirmation: false });
    for (const i of [1, 2, 3]) {
      expect(claim(t.deps, donor(i)).ok).toBe(true);
      t.advance(60_000);
    }
    expect(t.data.claims.map((c) => c.status)).toEqual(['pending', 'pending', 'pending']);
    expect(t.data.claims.every((c) => c.pendingAt && !c.confirmToken && !c.expiresAt)).toBe(true);
    const child = listChildren(t.deps).children.find((c) => c.code === 'CW-001')!;
    expect(child.state).toBe('available');
    expect(child.waiting).toBe(3);
    // Donors get the "we received your offer" email, organizers get one alert per offer.
    expect(t.emails.filter((e) => e.kind === 'pending')).toHaveLength(3);
    expect(t.emails.filter((e) => e.kind === 'organizer_pending')).toHaveLength(3);
    expect(t.emails.find((e) => e.kind === 'organizer_pending')!.text).not.toContain('donor1');
  });

  it('refuses a second offer from the same donor for the same child', () => {
    const t = makeDeps({ organizerApproval: true, maxClaimsPerDonor: 3 });
    expect(claim(t.deps, donor(1)).ok).toBe(true);
    expect(claim(t.deps, donor(1))).toEqual({ ok: false, error: 'already_applied' });
  });

  it('approving one offer declines the others, frees those donors and anonymizes them', () => {
    const t = makeDeps({ organizerApproval: true, emailConfirmation: false });
    for (const i of [1, 2, 3]) claim(t.deps, donor(i));
    t.data.claims[1]!.status = 'confirmed'; // organizer approves the second one in the Sheet
    const r = tick(t.deps);
    expect(r.declined).toBe(2);
    expect(t.data.claims.map((c) => c.status)).toEqual(['declined', 'confirmed', 'declined']);
    const declined = t.data.claims[0]!;
    expect(declined.declinedAt).toBeTruthy();
    expect(declined.email).toBe('');
    expect(t.emails.filter((e) => e.kind === 'declined').map((e) => e.to).sort()).toEqual([
      'donor1@example.com',
      'donor3@example.com',
    ]);
    expect(t.emails.filter((e) => e.kind === 'confirmed')).toHaveLength(1);
    // Confirmed after approval: no "confirmed without you" alert to organizers.
    expect(t.emails.some((e) => e.kind === 'organizer_confirmed')).toBe(false);
    expect(listChildren(t.deps).children[0]!.state).toBe('taken');
    // The declined donor can choose another child.
    expect(claim(t.deps, { ...donor(1), childCode: 'CW-002' }).ok).toBe(true);
    expect(claim(t.deps, { ...donor(4) })).toEqual({ ok: false, error: 'child_taken' });
  });

  it('email confirmation leads to organizer review, or to declined if someone was approved meanwhile', () => {
    const t = makeDeps({ organizerApproval: true });
    claim(t.deps, donor(1));
    claim(t.deps, donor(2));
    const [a, b] = t.data.claims;
    const first = confirmClaim(t.deps, a!.confirmToken);
    expect(first.ok && first.value.status).toBe('pending');
    expect(first.ok && first.value.steps).toEqual(['reserved', 'pending', 'confirmed', 'collected', 'delivered']);
    t.data.claims[0]!.status = 'confirmed';
    const second = confirmClaim(t.deps, b!.confirmToken);
    expect(second.ok && second.value.status).toBe('declined');
  });

  it('logs an error when two donors are approved for one child', () => {
    const t = makeDeps({ organizerApproval: true, emailConfirmation: false });
    claim(t.deps, donor(1));
    claim(t.deps, donor(2));
    for (const c of t.data.claims) c.status = 'confirmed';
    tick(t.deps);
    tick(t.deps);
    expect(t.data.log.filter((l) => l.event === 'child_has_two_donors')).toHaveLength(1);
  });
});

describe('email confirmation setting', () => {
  it('off, without approval: the gift is confirmed at once', () => {
    const t = makeDeps({ emailConfirmation: false, organizerApproval: false });
    const r = claim(t.deps);
    expect(r.ok).toBe(true);
    const c = t.data.claims[0]!;
    expect(c.status).toBe('confirmed');
    expect(c.confirmedAt).toBe(c.createdAt);
    expect(t.emails.map((e) => e.kind)).toEqual(['confirmed', 'organizer_confirmed']);
    expect(t.sms).toHaveLength(1);
    // Nothing to expire.
    t.advance(3 * DAY);
    expect(tick(t.deps).expired).toBe(0);
    if (r.ok) expect(getStatus(t.deps, r.value.statusToken).ok).toBe(true);
  });

  it('is skipped when the donor leaves an optional email empty', () => {
    const t = makeDeps({ fields: { ...DEFAULT_FIELDS, email: 'optional' } });
    expect(claim(t.deps, { email: '' }).ok).toBe(true);
    expect(t.data.claims[0]!.status).toBe('confirmed');
    expect(t.emails.map((e) => e.kind)).toEqual(['organizer_confirmed']);
    expect(t.sms).toHaveLength(1); // SMS still goes out without an email
    expect(t.data.claims[0]!.lastNotifiedStatus).toBe('confirmed');
  });

  it('donors without email do not collide in the per-donor limit', () => {
    const fields: FormFields = { ...DEFAULT_FIELDS, email: 'off' };
    const t = makeDeps({ fields, emailConfirmation: false });
    expect(claim(t.deps, { phone: '0888 100 001' }).ok).toBe(true);
    expect(claim(t.deps, { phone: '0888 100 002', childCode: 'CW-002' }).ok).toBe(true);
  });
});

describe('data deletion', () => {
  it('clears children addresses and the address list on the deletion date', () => {
    const t = makeDeps({ dataDeletionDate: '2026-12-02', childAddresses: ['с. Тест, ул. 1'] });
    t.data.children[0]!.address = 'с. Тест, ул. 1';
    tick(t.deps);
    expect(t.data.children[0]!.address).toBe('с. Тест, ул. 1');
    t.advance(DAY);
    tick(t.deps);
    expect(t.data.children[0]!.address).toBe('');
    expect(t.data.settings.childAddresses).toEqual([]);
  });
});

describe('package label', () => {
  it('tells donors to write the child name, age and gift code on the package', () => {
    const t = makeDeps({ emailConfirmation: false, deadline: '2026-12-03' });
    claim(t.deps);
    expect(t.emails.find((e) => e.kind === 'confirmed')!.text).toContain('Мария, 7 г., код CW-001');
    t.advance(DAY); // inside the reminder window
    tick(t.deps);
    expect(t.emails.find((e) => e.kind === 'reminder')!.text).toContain('Мария, 7 г., код CW-001');
  });
});
