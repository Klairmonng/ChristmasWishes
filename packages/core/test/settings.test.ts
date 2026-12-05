import { describe, expect, it } from 'vitest';
import {
  clampAge,
  createClaim,
  MIN_AGE,
  DEFAULT_FIELDS,
  DEFAULT_SETTINGS,
  listChildren,
  nextChildCode,
  resolveSettings,
  validateClaimInput,
  type FormFields,
  type Settings,
} from '../src';
import { input, makeDeps } from './helpers';

describe('resolveSettings', () => {
  it('fills missing values from the defaults', () => {
    const s = resolveSettings({ deadline: '2026-12-20' });
    expect(s.deadline).toBe('2026-12-20');
    expect(s.fields).toEqual(DEFAULT_FIELDS);
    expect(s.organizerApproval).toBe(DEFAULT_SETTINGS.organizerApproval);
  });

  it('keeps one way to reach the donor and fixes a bad prefix', () => {
    const s = resolveSettings({ fields: { ...DEFAULT_FIELDS, phone: 'off', email: 'off' }, childCodePrefix: 'bad prefix!' });
    expect(s.fields.phone).toBe('required');
    expect(s.childCodePrefix).toBe('CW');
    expect(resolveSettings({ childCodePrefix: ' bl ' }).childCodePrefix).toBe('BL');
    expect(resolveSettings({ fields: { phone: 'maybe' } as unknown as FormFields }).fields.phone).toBe('required');
  });
});

describe('max age setting', () => {
  it('defaults to 18 and keeps a sensible whole number', () => {
    expect(resolveSettings({}).maxAge).toBe(18);
    expect(resolveSettings({ maxAge: 65.7 }).maxAge).toBe(65);
    expect(resolveSettings({ maxAge: 999 }).maxAge).toBe(120);
    expect(resolveSettings({ maxAge: 0 }).maxAge).toBe(18);
    expect(resolveSettings({ maxAge: -5 }).maxAge).toBe(18);
    expect(resolveSettings({ maxAge: -0.5 }).maxAge).toBe(18);
    expect(resolveSettings({ maxAge: 'abc' } as unknown as Partial<Settings>).maxAge).toBe(18);
  });

  it('keeps a typed age between MIN_AGE and maxAge', () => {
    const s = { maxAge: 18 };
    expect(MIN_AGE).toBe(1);
    expect(clampAge(0, s)).toBe(1);
    expect(clampAge(-5, s)).toBe(1);
    expect(clampAge(-0.5, s)).toBe(1);
    expect(clampAge(-Infinity, s)).toBe(1);
    expect(clampAge(7.9, s)).toBe(7);
    expect(clampAge(40, s)).toBe(18);
    expect(clampAge(Number.NaN, s)).toBe(1);
  });
});

describe('budget hint and address list settings', () => {
  it('turns an old budget value into the sentences donors saw before', () => {
    const s = resolveSettings({ giftBudgetHint: '€20–30' } as unknown as Partial<Settings>);
    expect(s.giftBudgetHint.en).toBe('Suggested gift value: €20–30.');
    expect(s.giftBudgetHint.bg).toBe('Ориентировъчна стойност на подаръка: €20–30.');
    expect(resolveSettings({ giftBudgetHint: '' } as unknown as Partial<Settings>).giftBudgetHint.bg).toBe('');
  });

  it('cleans the address list', () => {
    const s = resolveSettings({ childAddresses: [' с. Едно ', '', 'с. Едно', 'с. Две'] });
    expect(s.childAddresses).toEqual(['с. Едно', 'с. Две']);
    expect(resolveSettings({}).childAddresses).toEqual([]);
  });

  function confirmedEmail(settings: Partial<Settings>) {
    const t = makeDeps({ emailConfirmation: false, ...settings });
    const v = validateClaimInput(input({ lang: 'en' }), t.deps.repo.getSettings());
    if (!v.ok) throw new Error(JSON.stringify(v));
    createClaim(t.deps, v.value);
    return { text: t.emails.find((e) => e.kind === 'confirmed')!.text, view: listChildren(t.deps).campaign };
  }

  it('shows the organizers\' own text in the email and on the site', () => {
    const { text, view } = confirmedEmail({ giftBudgetHint: { bg: 'Около 25 евро', en: 'About 25 euros' } });
    expect(text).toContain('About 25 euros. New toys and items only, please.');
    expect(view.giftBudgetHint).toEqual({ bg: 'Около 25 евро', mk: 'Около 25 евро', en: 'About 25 euros' });
  });

  it('hides the hint everywhere when switched off', () => {
    const { text, view } = confirmedEmail({ giftBudgetHintEnabled: false, giftBudgetHint: { bg: 'Около 25 евро' } });
    expect(text).not.toContain('евро'); // the hint (EN falls back to the BG text)
    expect(text).toContain('New toys and items only, please.');
    expect(view.giftBudgetHint).toEqual({ bg: '', mk: '', en: '' });
  });
});

describe('nextChildCode', () => {
  it('counts up from the highest number for the prefix', () => {
    const kids = [{ code: 'CW-001' }, { code: 'CW-007' }, { code: 'BL-002' }];
    expect(nextChildCode(kids, 'CW')).toBe('CW-008');
    expect(nextChildCode(kids, 'bl')).toBe('BL-003');
    expect(nextChildCode(kids, 'NEW')).toBe('NEW-001');
    expect(nextChildCode([], 'CW')).toBe('CW-001');
  });
});

describe('field toggles in validation', () => {
  const base = { handoffModes: DEFAULT_SETTINGS.handoffModes, pickupMunicipalities: DEFAULT_SETTINGS.pickupMunicipalities };
  const validate = (fields: Partial<FormFields>, overrides: Record<string, unknown> = {}) =>
    validateClaimInput(input(overrides), { ...base, fields: { ...DEFAULT_FIELDS, ...fields } });

  it('ignores fields that are off', () => {
    const r = validate({ email: 'off', address: 'off', pickupWindow: 'off', notes: 'off' }, { email: 'x', address: '', notes: 'hi' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ email: '', address: '', pickupWindow: '', notes: '' });
  });

  it('allows optional fields to be empty but still checks what is typed', () => {
    expect(validate({ address: 'optional', municipality: 'optional' }, { address: '', municipality: '' }).ok).toBe(true);
    const bad = validate({ email: 'optional' }, { email: 'not-an-email' });
    expect(!bad.ok && bad.fields).toEqual({ email: 'invalid' });
  });

  it('requires a phone or an email when both are optional', () => {
    const r = validate({ phone: 'optional', email: 'optional' }, { phone: '', email: '' });
    expect(!r.ok && r.fields).toEqual({ phone: 'required', email: 'required' });
    expect(validate({ phone: 'optional', email: 'optional' }, { phone: '' }).ok).toBe(true);
  });

  it('requires a note when set to required', () => {
    const r = validate({ notes: 'required' }, { notes: '' });
    expect(!r.ok && r.fields).toEqual({ notes: 'required' });
  });

  it('drops the SMS opt-in without a phone', () => {
    const r = validate({ phone: 'off' }, { smsOptIn: true });
    expect(r.ok && r.value.smsOptIn).toBe(false);
  });

  it('accepts codes with a custom prefix', () => {
    expect(validate({}, { childCode: 'bl-012' }).ok).toBe(true);
    expect(validate({}, { childCode: 'BG2026-1' }).ok).toBe(true);
    expect(validate({}, { childCode: '12-001' }).ok).toBe(false);
  });
});
