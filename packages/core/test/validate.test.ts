import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, cleanText, normalizePhone, sheetSafe, transliterate, validateClaimInput, validateTracking } from '../src';
import { input } from './helpers';

const settings = DEFAULT_SETTINGS;

describe('validateClaimInput', () => {
  it('normalizes a valid pickup claim', () => {
    const r = validateClaimInput(input({ name: '  Георги   Петров ' }), settings);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.name).toBe('Георги Петров');
    expect(r.value.phone).toBe('+359888123456');
    expect(r.value.email).toBe('georgi@example.com');
    expect(r.value.handoffMode).toBe('pickup');
  });

  it.each(['+359 888 123 456', '00359888123456', '0888123456'])('accepts phone %s', (phone) => {
    const r = validateClaimInput(input({ phone }), settings);
    expect(r.ok && r.value.phone).toBe('+359888123456');
  });

  it('accepts Macedonian names', () => {
    expect(validateClaimInput(input({ name: 'Ѓорѓи Јовановски' }), settings).ok).toBe(true);
  });

  it('reports field errors', () => {
    const r = validateClaimInput(
      input({ name: '1', phone: '123', email: 'nope', municipality: 'София', address: '', consent: false, childCode: 'x' }),
      settings,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe('validation');
    expect(r.fields).toMatchObject({
      name: 'invalid',
      phone: 'invalid',
      email: 'invalid',
      municipality: 'invalid',
      address: 'required',
      consent: 'required',
      childCode: 'invalid',
    });
  });

  it('rejects a handoff mode that is switched off', () => {
    const r = validateClaimInput(input({ handoffMode: 'courier' }), settings);
    expect(!r.ok && r.fields?.handoffMode).toBe('invalid');
  });

  it('drops the address when the gift is not picked up', () => {
    const r = validateClaimInput(input({ handoffMode: 'dropoff', municipality: '', address: '' }), {
      ...settings,
      handoffModes: ['pickup', 'dropoff'],
    });
    expect(r.ok && r.value.address).toBe('');
  });

  it('rejects non-objects and bad idempotency keys', () => {
    expect(validateClaimInput(null, settings)).toEqual({ ok: false, error: 'bad_request' });
    const r = validateClaimInput(input({ idempotencyKey: 'x' }), settings);
    expect(!r.ok && r.fields?.idempotencyKey).toBe('invalid');
  });

  it('limits notes length', () => {
    const r = validateClaimInput(input({ notes: 'a'.repeat(501) }), settings);
    expect(!r.ok && r.fields?.notes).toBe('too_long');
  });
});

describe('helpers', () => {
  it('normalizePhone rejects junk', () => {
    expect(normalizePhone('hello')).toBeNull();
    expect(normalizePhone('')).toBeNull();
  });
  it('transliterates Bulgarian and Macedonian', () => {
    expect(transliterate('Мария')).toBe('Mariya');
    expect(transliterate('Щастливец Жоро')).toBe('Shtastlivets Zhoro');
    expect(transliterate('Ѓорѓи')).toBe('Gjorgji');
  });
  it('sheetSafe neutralizes formulas', () => {
    expect(sheetSafe('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(sheetSafe('+359888')).toBe(`'+359888`);
    expect(sheetSafe('Иван')).toBe('Иван');
  });
  it('cleanText strips control characters', () => {
    expect(cleanText('a\u0000b\n c')).toBe('a b c');
    expect(cleanText('line1\nline2', true)).toBe('line1\nline2');
  });
  it('validateTracking', () => {
    expect(validateTracking({ courier: 'speedy', trackingNumber: '1234 5678' }).ok).toBe(true);
    expect(validateTracking({ courier: 'dhl', trackingNumber: '' }).ok).toBe(false);
  });
});
