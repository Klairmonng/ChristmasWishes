import { describe, expect, it } from 'vitest';
import {
  cancelClaim,
  confirmClaim,
  createClaim,
  getStatus,
  listChildren,
  validateClaimInput,
  type Deps,
} from '../src';
import { DAY, HOUR, input, makeDeps } from './helpers';

function claim(deps: Deps, overrides: Record<string, unknown> = {}) {
  const v = validateClaimInput(input(overrides), deps.repo.getSettings());
  if (!v.ok) throw new Error(JSON.stringify(v));
  return createClaim(deps, v.value);
}

describe('createClaim', () => {
  it('reserves the child and sends the confirm email', () => {
    const t = makeDeps();
    const r = claim(t.deps);
    expect(r.ok).toBe(true);
    expect(t.data.claims).toHaveLength(1);
    const c = t.data.claims[0]!;
    expect(c.status).toBe('reserved');
    expect(c.expiresAt).toBe(new Date(Date.parse(c.createdAt) + 24 * HOUR).toISOString());
    expect(t.emails).toHaveLength(1);
    expect(t.emails[0]!.kind).toBe('reserved');
    expect(t.emails[0]!.html).toContain(`/confirm/#${c.confirmToken}`);
    expect(c.lastNotifiedStatus).toBe('reserved');
  });

  it('allows only one donor per child', () => {
    const t = makeDeps();
    expect(claim(t.deps).ok).toBe(true);
    const second = claim(t.deps, { phone: '0899 111 222', email: 'other@example.com' });
    expect(second).toEqual({ ok: false, error: 'child_taken' });
  });

  it('has no per-donor limit by default', () => {
    const t = makeDeps();
    for (const childCode of ['CW-001', 'CW-002']) expect(claim(t.deps, { childCode }).ok).toBe(true);
  });

  it('enforces a per-donor limit by phone or email when one is set', () => {
    const t = makeDeps({ maxClaimsPerDonor: 1 });
    expect(claim(t.deps).ok).toBe(true);
    expect(claim(t.deps, { childCode: 'CW-002', email: 'new@example.com' })).toEqual({ ok: false, error: 'donor_limit' });
    expect(claim(t.deps, { childCode: 'CW-002', phone: '0899 111 222' })).toEqual({ ok: false, error: 'donor_limit' });
  });

  it('respects a raised limit', () => {
    const t = makeDeps({ maxClaimsPerDonor: 2 });
    expect(claim(t.deps).ok).toBe(true);
    expect(claim(t.deps, { childCode: 'CW-002' }).ok).toBe(true);
  });

  it('treats a missing or negative limit as no limit', () => {
    expect(makeDeps({ maxClaimsPerDonor: -3 }).deps.repo.getSettings().maxClaimsPerDonor).toBe(0);
    expect(makeDeps({ maxClaimsPerDonor: Number.NaN }).deps.repo.getSettings().maxClaimsPerDonor).toBe(0);
  });

  it('is idempotent for retries', () => {
    const t = makeDeps();
    const first = claim(t.deps, { idempotencyKey: 'retry-key-123' });
    const again = claim(t.deps, { idempotencyKey: 'retry-key-123' });
    expect(again).toEqual(first);
    expect(t.data.claims).toHaveLength(1);
    expect(t.emails).toHaveLength(1);
  });

  it('refuses when the campaign is closed or the child is hidden', () => {
    expect(claim(makeDeps({ campaignOpen: false }).deps)).toEqual({ ok: false, error: 'campaign_closed' });
    const t = makeDeps();
    expect(claim(t.deps, { childCode: 'CW-003' })).toEqual({ ok: false, error: 'child_not_found' }); // no consent
    expect(claim(t.deps, { childCode: 'CW-004' })).toEqual({ ok: false, error: 'child_not_found' }); // unpublished
  });

  it('still creates the claim when the email fails (job retries)', () => {
    const t = makeDeps();
    t.ctl.failEmail = true;
    expect(claim(t.deps).ok).toBe(true);
    expect(t.data.claims[0]!.notifyAttempts).toBe(1);
    expect(t.data.claims[0]!.lastNotifiedStatus).toBeUndefined();
  });
});

describe('listChildren', () => {
  it('shows only published children with consent, with no private data', () => {
    const t = makeDeps();
    claim(t.deps);
    const view = listChildren(t.deps);
    expect(view.children.map((c) => c.code)).toEqual(['CW-001', 'CW-002']);
    expect(view.stats).toEqual({ total: 2, available: 1, taken: 1, delivered: 0 });
    const json = JSON.stringify(view);
    for (const secret of ['secret note', 'Георги', '+359888123456', 'georgi@example.com', 'Тодор']) {
      expect(json).not.toContain(secret);
    }
    expect(view.children[0]!.wish.mk).toBe('LEGO комплект'); // falls back to BG
    expect(view.children[1]!.firstNameLatin).toBe('Ivan');
  });
});

describe('confirm / status / cancel', () => {
  it('confirms within the window, sends email + SMS + organizer alert', () => {
    const t = makeDeps();
    claim(t.deps);
    const c = t.data.claims[0]!;
    const r = confirmClaim(t.deps, c.confirmToken);
    expect(r.ok && r.value.status).toBe('confirmed');
    expect(t.emails.map((e) => e.kind)).toEqual(['reserved', 'confirmed', 'organizer_confirmed']);
    expect(t.emails[2]!.to).toBe('org@example.org');
    // the organizer alert carries the child's details and every donor form field switched on (all, by default)
    const org = t.emails[2]!;
    expect(org.subject).toContain('CW-001 – Мария, 7 г.');
    expect(org.subject).not.toContain('Георги');
    for (const s of [
      'Мария, 7 г.',
      'LEGO комплект',
      'Играчка',
      'secret note',
      'Дарител: Георги Петров',
      'Телефон: +359888123456',
      'Имейл: georgi@example.com',
      'Община: Благоевград',
      'Адрес на дарителя: ул. Тодор Александров 1',
      'Удобно време за връзка: Събота и неделя',
      'изтрийте имейла след края на кампанията, най-късно на 31 януари',
    ]) {
      expect(org.text).toContain(s);
    }
    expect(org.html).toContain('georgi@example.com');
    expect(org.text).not.toContain('Бележка от дарителя'); // optional and left empty
    expect(t.sms).toHaveLength(1);
    expect(t.sms[0]!.to).toBe('+359888123456');
    // confirming twice is harmless
    expect(confirmClaim(t.deps, c.confirmToken).ok).toBe(true);
    expect(t.emails).toHaveLength(3);
  });

  it('does not send SMS without opt-in', () => {
    const t = makeDeps();
    claim(t.deps, { smsOptIn: false });
    confirmClaim(t.deps, t.data.claims[0]!.confirmToken);
    expect(t.sms).toHaveLength(0);
  });

  it('rejects confirmation after the window and releases the child', () => {
    const t = makeDeps();
    claim(t.deps);
    const token = t.data.claims[0]!.confirmToken;
    t.advance(DAY + 1);
    expect(confirmClaim(t.deps, token)).toEqual({ ok: false, error: 'expired' });
    expect(t.data.claims[0]!.status).toBe('expired');
    expect(listChildren(t.deps).stats.available).toBe(2);
  });

  it('returns not_found for unknown tokens', () => {
    const t = makeDeps();
    expect(confirmClaim(t.deps, 'abc')).toEqual({ ok: false, error: 'not_found' });
    expect(getStatus(t.deps, 'f'.repeat(64))).toEqual({ ok: false, error: 'not_found' });
  });

  it('status view has a timeline and cancel flag', () => {
    const t = makeDeps({ donorCancellation: true });
    const r = claim(t.deps);
    if (!r.ok) throw new Error();
    const s = getStatus(t.deps, r.value.statusToken);
    expect(s.ok && s.value.status).toBe('reserved');
    expect(s.ok && s.value.canCancel).toBe(true);
    expect(s.ok && s.value.timeline.map((x) => x.status)).toEqual(['reserved']);
    expect(JSON.stringify(s)).not.toContain('georgi@example.com');
  });

  it('donor can cancel; data is anonymized and the child released', () => {
    const t = makeDeps({ donorCancellation: true });
    const r = claim(t.deps);
    if (!r.ok) throw new Error();
    const res = cancelClaim(t.deps, r.value.statusToken);
    expect(res.ok && res.value.status).toBe('cancelled');
    const c = t.data.claims[0]!;
    expect(c.email).toBe('');
    expect(c.phone).toBe('');
    expect(c.anonymizedAt).toBeTruthy();
    expect(t.emails.at(-1)!.kind).toBe('cancelled');
    expect(listChildren(t.deps).stats.available).toBe(2);
  });

  it('cannot cancel when online cancellation is off (the default)', () => {
    const t = makeDeps();
    const r = claim(t.deps);
    if (!r.ok) throw new Error();
    expect(cancelClaim(t.deps, r.value.statusToken)).toEqual({ ok: false, error: 'not_cancellable' });
    const s = getStatus(t.deps, r.value.statusToken);
    expect(s.ok && s.value.canCancel).toBe(false);
    expect(t.data.claims[0]!.status).toBe('reserved');
    confirmClaim(t.deps, t.data.claims[0]!.confirmToken);
    const mail = t.emails.find((e) => e.kind === 'confirmed')!;
    // The confirmation email (Bulgarian here) asks donors to write instead of pointing to a cancel button.
    expect(mail.text).not.toContain('да се откажете');
    expect(mail.text).toContain('кажете ни');
  });

  it('cannot cancel once collected', () => {
    const t = makeDeps({ donorCancellation: true });
    const r = claim(t.deps);
    if (!r.ok) throw new Error();
    t.data.claims[0]!.status = 'collected';
    expect(cancelClaim(t.deps, r.value.statusToken)).toEqual({ ok: false, error: 'not_cancellable' });
  });
});
