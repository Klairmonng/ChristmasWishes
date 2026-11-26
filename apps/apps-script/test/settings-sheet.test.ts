import { DEFAULT_SETTINGS, resolveSettings } from '@cw/core';
import { describe, expect, it } from 'vitest';
import { cellBool, cellDate, cellText, columnLetter, queueFormula, toCell } from '../src/schema';
import { parseMessages, parseSettings, SETTING_KEYS, settingsCells } from '../src/settings-sheet';

const rows = (pairs: [string, unknown][]) => pairs.map(([key, value]) => ({ key, value }));

describe('Settings tab', () => {
  it('round-trips the defaults', () => {
    const cells = settingsCells(DEFAULT_SETTINGS);
    const parsed = resolveSettings(parseSettings(rows([...cells])));
    expect(parsed).toEqual(resolveSettings(DEFAULT_SETTINGS));
  });

  it('has a row and a note for every key it writes', () => {
    const keys = new Set(SETTING_KEYS.map(([k]) => k));
    for (const key of settingsCells(DEFAULT_SETTINGS).keys()) expect(keys.has(key)).toBe(true);
    for (const [, , note] of SETTING_KEYS) expect(note.length).toBeGreaterThan(5);
  });

  it('reads what organizers type', () => {
    const s = resolveSettings(
      parseSettings(
        rows([
          ['campaign_open', 'не'],
          ['Deadline', '18.12.2026'],
          ['data_deletion_date', new Date(2027, 1, 15)],
          ['max_claims_per_donor', '2'],
          ['confirm_window_hours', 'abc'],
          ['field_notes', 'OFF'],
          ['field_phone', 'off'],
          ['field_email', 'off'],
          ['handoff_modes', 'pickup, Courier, bogus'],
          ['child_addresses', 'ул. Първа 1, Благоевград\nул. Втора 2'],
          ['child_addresses', 'ул. Трета 3'],
          ['gift_budget_hint_bg', 'До 30 евро.'],
          ['sms_enabled', false],
        ]),
      ),
    );
    expect(s.campaignOpen).toBe(false);
    expect(s.deadline).toBe('2026-12-18');
    expect(s.dataDeletionDate).toBe('2027-02-15');
    expect(s.maxClaimsPerDonor).toBe(2);
    expect(s.confirmWindowHours).toBe(DEFAULT_SETTINGS.confirmWindowHours);
    expect(s.fields.notes).toBe('off');
    // Phone and email can't both be off.
    expect(s.fields.phone).toBe('required');
    expect(s.handoffModes).toEqual(['pickup', 'courier']);
    expect(s.childAddresses).toEqual(['ул. Първа 1, Благоевград', 'ул. Втора 2', 'ул. Трета 3']);
    expect(s.giftBudgetHint).toEqual({ bg: 'До 30 евро.', mk: '', en: '' });
    expect(s.smsEnabled).toBe(false);
  });

  it('falls back to defaults for empty cells', () => {
    const s = resolveSettings(parseSettings(rows([['deadline', ''], ['campaign_open', 'maybe'], ['pickup_municipalities', '']])));
    expect(s.deadline).toBe(DEFAULT_SETTINGS.deadline);
    expect(s.campaignOpen).toBe(true);
    expect(s.pickupMunicipalities).toEqual(DEFAULT_SETTINGS.pickupMunicipalities);
  });
});

describe('Messages tab', () => {
  it('keeps filled rows for known kinds and languages', () => {
    const texts = parseMessages([
      { kind: 'confirmed', lang: 'bg', subject: 'Благодарим, {name}', body: 'Ред 1\n\nРед 2' },
      { kind: 'confirmed', lang: 'en', subject: '', body: '' },
      { kind: 'unknown', lang: 'bg', subject: 'x', body: 'y' },
      { kind: 'pending', lang: 'de', subject: 'x', body: 'y' },
    ]);
    expect(Object.keys(texts)).toEqual(['confirmed.bg']);
    expect(texts['confirmed.bg']!.body).toBe('Ред 1\n\nРед 2');
  });
});

describe('cells', () => {
  it('guards formulas on write and removes the guard on read', () => {
    expect(toCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(toCell('+359888123456')).toBe(`'+359888123456`);
    expect(cellText(`'+359888123456`)).toBe('+359888123456');
    expect(cellText(`'quoted`)).toBe(`'quoted`);
  });

  it('reads checkboxes, words and dates', () => {
    expect(cellBool(true)).toBe(true);
    expect(cellBool('Да')).toBe(true);
    expect(cellBool('FALSE')).toBe(false);
    expect(cellBool('?')).toBeUndefined();
    expect(cellDate('2026-1-5')).toBe('2026-01-05');
    expect(cellDate('5.1.2026 г.')).toBe('2026-01-05');
    expect(cellDate('soon')).toBeUndefined();
    expect(cellText(new Date('2026-12-01T10:00:00Z'))).toBe('2026-12-01T10:00:00.000Z');
  });

  it('builds the Queue formula from column positions', () => {
    expect(columnLetter(0)).toBe('A');
    expect(columnLetter(25)).toBe('Z');
    expect(columnLetter(35)).toBe('AJ');
    const col = new Map(['child_code', 'created_at', 'status', 'donor_name', 'phone', 'email', 'municipality', 'pickup_window', 'donor_notes', 'claim_id'].map((h, i) => [h, i]));
    const f = queueFormula(col);
    expect(f).toContain('FILTER({Claims!A2:A,Claims!B2:B,Claims!C2:C');
    expect(f).toContain('(Claims!C2:C="pending")+(Claims!C2:C="reserved")');
  });
});
