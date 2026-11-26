import { confirmClaim, createClaim, getStatus, tick, validateClaimInput, type ClaimInput } from '@cw/core';
import { describe, expect, it } from 'vitest';
import { TAB } from '../src/schema';
import { childRow, CHILDREN, claimPayload, sheetDeps } from './fake-sheet';

const APPROVAL = [
  ['organizer_approval', true],
  ['organizer_alert_email', 'org@example.org'],
];

function claim(t: ReturnType<typeof sheetDeps>, overrides: Record<string, unknown> = {}) {
  const input = validateClaimInput(claimPayload(overrides), t.repo.getSettings());
  if (!input.ok) throw new Error(JSON.stringify(input));
  return createClaim(t.deps, input.value as ClaimInput);
}

const tokenOf = (t: ReturnType<typeof sheetDeps>, id: string) => t.repo.listClaims().find((c) => c.id === id)!;

describe('Sheet repo with the claim rules', () => {
  it('writes a claim row by header name, as text, with formula guards', () => {
    const t = sheetDeps(CHILDREN, APPROVAL);
    const res = claim(t, { notes: '=IMPORTXML("http://x")' });
    expect(res.ok).toBe(true);
    const [row] = t.tabs[TAB.claims]!.objects();
    expect(row!.child_code).toBe('CW-001');
    expect(row!.status).toBe('reserved');
    expect(row!.phone).toBe(`'+359888123456`);
    expect(row!.email).toBe('georgi@example.com');
    expect(row!.donor_notes).toBe(`'=IMPORTXML("http://x")`);
    expect(row!.sms_opt_in).toBe(false);
    // Read back without the guard.
    const [c] = t.repo.listClaims();
    expect(c!.phone).toBe('+359888123456');
    expect(c!.donorNotes).toBe('=IMPORTXML("http://x")');
    // The reserved email went out during the request.
    expect(t.emails.map((e) => e.kind)).toEqual(['reserved']);
  });

  it('runs confirm → organizer approval → decline of the other offer', () => {
    const t = sheetDeps(CHILDREN, APPROVAL);
    claim(t);
    claim(t, { phone: '0888 999 999', email: 'other@example.org' });
    const [first, second] = t.repo.listClaims();
    const confirmed = confirmClaim(t.deps, first!.confirmToken);
    expect(confirmed.ok && confirmed.value.status).toBe('pending');
    expect(t.tabs[TAB.claims]!.objects()[0]!.status).toBe('pending');

    // An organizer picks "confirmed" in the status dropdown.
    const tab = t.tabs[TAB.claims]!;
    const statusCol = (tab.values[0] as string[]).indexOf('status');
    tab.values[1]![statusCol] = 'confirmed';

    t.repo.refresh();
    const report = tick(t.deps);
    expect(report.failedSteps).toEqual([]);
    const rows = tab.objects();
    expect(rows[0]!.status).toBe('confirmed');
    expect(rows[0]!.confirmed_at).not.toBe('');
    expect(rows[0]!.last_notified_status).toBe('confirmed');
    expect(rows[1]!.status).toBe('declined');
    // Declined donors are notified, then their data is cleared.
    expect(rows[1]!.donor_name).toBe('');
    expect(rows[1]!.anonymized_at).not.toBe('');
    expect(t.emails.filter((e) => e.to === 'other@example.org').map((e) => e.kind)).toContain('declined');
    expect(getStatus(t.deps, second!.statusToken).ok).toBe(true);
    // Every organizer-facing step logged to the Log tab.
    const events = t.tabs[TAB.log]!.objects().map((r) => r.event);
    expect(events).toContain('claim_created');
    expect(events).toContain('claim_declined');
  });

  it('finds the right row after organizers sort the tab', () => {
    const t = sheetDeps(CHILDREN, []);
    claim(t, { childCode: 'CW-002' });
    claim(t, { childCode: 'CW-001', phone: '0888 999 999', email: 'other@example.org' });
    const [a, b] = t.repo.listClaims();
    // Swap the two data rows behind the repo's back.
    const tab = t.tabs[TAB.claims]!;
    [tab.values[1], tab.values[2]] = [tab.values[2]!, tab.values[1]!];
    t.repo.updateClaim(a!.id, { organizerNotes: 'для A' });
    t.repo.updateClaim(b!.id, { organizerNotes: 'для B' });
    const byId = Object.fromEntries(tab.objects().map((r) => [r.claim_id, r.organizer_notes]));
    expect(byId[a!.id]).toBe('для A');
    expect(byId[b!.id]).toBe('для B');
    expect(tokenOf(t, a!.id).organizerNotes).toBe('для A');
  });

  it('reads children leniently and skips rows it cannot use', () => {
    const t = sheetDeps(
      [
        ...CHILDREN,
        childRow({ code: 'cw-003', first_name: 'Ана', age: '9', category: 'Unknown', wish_bg: 'Топка', published: 'да', guardian_consent: true }),
        childRow({ code: 'CW-004', first_name: 'Без възраст', age: '', wish_bg: 'x' }),
        childRow({ first_name: 'Нов', age: 4, wish_bg: 'Кукла' }),
      ],
      [],
    );
    const kids = t.repo.listChildren();
    expect(kids.map((c) => c.code)).toEqual(['CW-001', 'CW-002', 'CW-003']);
    expect(kids[2]).toMatchObject({ age: 9, category: 'other', published: true, guardianConsent: true });
  });

  it('fills missing child codes from the prefix and writes child states', () => {
    const t = sheetDeps(
      [...CHILDREN, childRow({ first_name: 'Нов', age: 4, wish_bg: 'Кукла' }), childRow({ first_name: 'Друг', age: 6, wish_bg: 'Книга' })],
      [
        ['child_code_prefix', 'cw'],
        ['organizer_approval', false],
      ],
    );
    expect(t.repo.fillChildCodes()).toEqual(['CW-003', 'CW-004']);
    expect(t.repo.fillChildCodes()).toEqual([]);

    claim(t);
    t.repo.refresh();
    expect(t.repo.syncChildStates()).toBe(4);
    const states = Object.fromEntries(t.tabs[TAB.children]!.objects().map((r) => [r.code, r.state]));
    // Without organizer approval a reserved claim already takes the child.
    expect(states).toEqual({ 'CW-001': 'taken', 'CW-002': 'available', 'CW-003': 'available', 'CW-004': 'available' });
    expect(t.repo.syncChildStates()).toBe(0);
  });

  it('skips claims with an unknown status and reports them', () => {
    const t = sheetDeps(CHILDREN, []);
    claim(t);
    const tab = t.tabs[TAB.claims]!;
    tab.values[1]![(tab.values[0] as string[]).indexOf('status')] = 'confirmd';
    t.repo.refresh();
    expect(t.repo.listClaims()).toEqual([]);
    expect(t.repo.problems()[0]).toContain('unknown status "confirmd"');
  });

  it('updates settings, clearing repeated list rows', () => {
    const t = sheetDeps(CHILDREN, [
      ['child_addresses', 'ул. Първа 1'],
      ['child_addresses', 'ул. Втора 2'],
    ]);
    expect(t.repo.getSettings().childAddresses).toEqual(['ул. Първа 1', 'ул. Втора 2']);
    t.repo.updateSettings({ childAddresses: [], campaignOpen: false });
    const s = t.repo.getSettings();
    expect(s.childAddresses).toEqual([]);
    expect(s.campaignOpen).toBe(false);
    const values = t.tabs[TAB.settings]!.objects().map((r) => [r.key, r.value]);
    expect(values).toEqual([
      ['child_addresses', ''],
      ['child_addresses', ''],
      ['campaign_open', false],
    ]);
  });

  it('uses organizer email texts from the Messages tab', () => {
    const t = sheetDeps(CHILDREN, []);
    t.tabs[TAB.messages]!.values.push(['reserved', 'bg', 'Потвърди за {child}', 'Здравей отново.\n\nКод: {code}']);
    claim(t);
    expect(t.emails[0]!.subject).toBe('Потвърди за Мария');
    expect(t.emails[0]!.text).toContain('Код: CW-001');
  });

  it('appends to the Log without reading it', () => {
    const t = sheetDeps(CHILDREN, []);
    const log = t.tabs[TAB.log]!;
    t.repo.log({ at: '2026-12-01T10:00:00.000Z', level: 'info', event: 'x', detail: '-1' });
    expect(log.reads).toBe(0);
    expect(log.objects()[0]).toMatchObject({ event: 'x', detail: `'-1` });
    expect(t.repo.listLog()).toEqual([{ at: '2026-12-01T10:00:00.000Z', level: 'info', event: 'x', detail: '-1' }]);
  });

  it('names the tab and columns when the Sheet is broken', () => {
    const t = sheetDeps(CHILDREN, []);
    t.tabs[TAB.claims]!.values[0] = ['claim_id', 'status'];
    expect(() => t.repo.listClaims()).toThrow(/Sheet "Claims" is missing columns: created_at/);
  });
});
