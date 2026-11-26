import { describe, expect, it } from 'vitest';
import { DEFAULT_FIELDS, DEFAULT_SETTINGS, nextChildCode, resolveSettings, validateClaimInput, type FormFields } from '../src';
import { input } from './helpers';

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
