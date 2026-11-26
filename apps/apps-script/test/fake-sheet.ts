import { randomUUID } from 'node:crypto';
import type { Deps, EmailMessage } from '@cw/core';
import { CHILD_HEADERS, CLAIM_HEADERS, LOG_HEADERS, MESSAGES_HEADERS, SETTINGS_HEADERS, TAB } from '../src/schema';
import { createSheetRepo } from '../src/sheet-repo';
import type { MetaStore, SheetTab, Workbook } from '../src/workbook';

/** In-memory tab. Keeps written values as given (a leading apostrophe stays), the stricter case. */
export class FakeTab implements SheetTab {
  reads = 0;
  constructor(public values: unknown[][]) {}
  read() {
    this.reads++;
    return this.values.map((r) => r.slice());
  }
  readRow(row: number) {
    return (this.values[row - 1] ?? []).slice();
  }
  readCell(row: number, col: number) {
    return this.values[row - 1]?.[col - 1] ?? '';
  }
  write(row: number, col: number, value: unknown) {
    while (this.values.length < row) this.values.push([]);
    const r = this.values[row - 1]!;
    while (r.length < col) r.push('');
    r[col - 1] = value;
  }
  append(values: unknown[]) {
    this.values.push(values.slice());
  }
  /** Rows as objects keyed by header, for assertions. */
  objects(): Record<string, unknown>[] {
    const [header = [], ...rows] = this.values;
    return rows.map((r) => Object.fromEntries(header.map((h, i) => [String(h), r[i] ?? ''])));
  }
}

export const childRow = (o: Partial<Record<(typeof CHILD_HEADERS)[number], unknown>>) =>
  CHILD_HEADERS.map((h) => o[h] ?? '');

export function fakeBook(children: unknown[][] = [], settings: unknown[][] = []) {
  const tabs: Record<string, FakeTab> = {
    [TAB.children]: new FakeTab([[...CHILD_HEADERS], ...children]),
    [TAB.claims]: new FakeTab([[...CLAIM_HEADERS]]),
    [TAB.settings]: new FakeTab([[...SETTINGS_HEADERS], ...settings]),
    [TAB.messages]: new FakeTab([[...MESSAGES_HEADERS]]),
    [TAB.log]: new FakeTab([[...LOG_HEADERS]]),
  };
  const book: Workbook = { tab: (name) => tabs[name] ?? null };
  const store = new Map<string, string>();
  const meta: MetaStore = { get: (k) => store.get(k), set: (k, v) => void store.set(k, v) };
  return { tabs, book, meta, store };
}

export const START = Date.parse('2026-12-01T10:00:00Z');

/** Core deps over a fake Sheet, with a controllable clock and captured emails. */
export function sheetDeps(children: unknown[][], settings: unknown[][]) {
  const f = fakeBook(children, settings);
  const repo = createSheetRepo(f.book, f.meta);
  let now = START;
  let locks = 0;
  const emails: EmailMessage[] = [];
  const deps: Deps = {
    repo,
    lock: {
      run(fn) {
        locks++;
        repo.refresh();
        return fn();
      },
    },
    clock: { now: () => new Date(now) },
    mailer: { send: (m) => void emails.push(m) },
    sms: { send: () => {} },
    ids: { uuid: () => randomUUID() },
    siteUrl: 'https://wishes.example.org',
  };
  return { ...f, repo, deps, emails, advance: (ms: number) => (now += ms), locks: () => locks };
}

export const CHILDREN = [
  childRow({ code: 'CW-001', first_name: 'Мария', age: 7, category: 'toy', wish_bg: 'LEGO', published: true, guardian_consent: true }),
  childRow({ code: 'CW-002', first_name: 'Иван', age: 5, category: 'book', wish_bg: 'Книжка', published: true, guardian_consent: true }),
];

export function claimPayload(overrides: Record<string, unknown> = {}) {
  return {
    childCode: 'CW-001',
    name: 'Георги Петров',
    phone: '0888 123 456',
    email: 'Georgi@Example.com',
    municipality: 'Благоевград',
    address: 'ул. Тодор Александров 1',
    pickupWindow: 'weekend',
    notes: '',
    lang: 'bg',
    smsOptIn: false,
    consent: true,
    consentVersion: '2026-11-26',
    idempotencyKey: randomUUID(),
    handoffMode: 'pickup',
    ...overrides,
  };
}
