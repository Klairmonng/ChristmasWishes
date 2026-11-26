import {
  CATEGORIES,
  childState,
  emailTextKey,
  HANDOFF_MODES,
  isLang,
  isStatus,
  nextChildCode,
  resolveSettings,
  type Category,
  type Child,
  type Claim,
  type HandoffMode,
  type LogEntry,
  type Repo,
  type Settings,
} from '@cw/core';
import {
  CHILD_HEADERS,
  CLAIM_COLUMNS,
  CLAIM_HEADER_OF,
  CLAIM_HEADERS,
  cellBool,
  cellInt,
  cellText,
  headerIndex,
  LOG_HEADERS,
  MESSAGES_HEADERS,
  SETTINGS_HEADERS,
  TAB,
  toCell,
} from './schema';
import { parseMessages, parseSettings, settingsCells } from './settings-sheet';
import type { MetaStore, SheetTab, Workbook } from './workbook';

const META_PREFIX = 'meta:';

interface Table {
  tab: SheetTab;
  col: Map<string, number>;
  /** Data rows; rows[i] is sheet row i + 2. */
  rows: unknown[][];
}

export interface SheetRepo extends Repo {
  /** Drops cached children, claims and log. Called whenever the lock is taken, so rules see fresh data. */
  refresh(): void;
  /** Gives children without a code the next free code for the prefix. Returns the codes given. */
  fillChildCodes(): string[];
  /** Writes each child's available / taken / delivered state. Returns how many cells changed. */
  syncChildStates(): number;
  /** Claims rows the repo had to skip (for example an unknown status), as short descriptions. */
  problems(): string[];
}

const CHILD_FIELD_HEADER: Partial<Record<keyof Child, string>> = {
  code: 'code',
  firstName: 'first_name',
  firstNameLatin: 'first_name_latin',
  age: 'age',
  category: 'category',
  published: 'published',
  guardianConsent: 'guardian_consent',
  address: 'address',
  internalNotes: 'internal_notes',
};

/** Repo over the Google Sheet. Columns are found by header name, so organizers may reorder or add columns. */
export function createSheetRepo(book: Workbook, meta: MetaStore): SheetRepo {
  const cache = new Map<string, Table>();
  let settings: Settings | undefined;
  let problems: string[] = [];

  const required: Record<string, readonly string[]> = {
    [TAB.children]: CHILD_HEADERS,
    [TAB.claims]: CLAIM_HEADERS,
    [TAB.settings]: SETTINGS_HEADERS.slice(0, 2),
    [TAB.messages]: MESSAGES_HEADERS,
    [TAB.log]: LOG_HEADERS,
  };

  function table(name: string): Table {
    const hit = cache.get(name);
    if (hit) return hit;
    const tab = book.tab(name);
    if (!tab) throw new Error(`Sheet "${name}" not found. Run Setup.`);
    const values = tab.read();
    const col = headerIndex(name, values[0] ?? [], required[name] ?? []);
    const t: Table = { tab, col, rows: values.slice(1) };
    cache.set(name, t);
    return t;
  }

  const get = (t: Table, row: unknown[], header: string) => {
    const i = t.col.get(header);
    return i === undefined ? '' : row[i];
  };

  function writeCells(t: Table, index: number, cells: [header: string, value: unknown][]) {
    const row = t.rows[index]!;
    for (const [header, value] of cells) {
      const i = t.col.get(header);
      if (i === undefined) continue;
      const v = toCell(value);
      t.tab.write(index + 2, i + 1, v);
      row[i] = v;
    }
  }

  /**
   * Finds the row whose `header` cell holds `key` and checks the live cell before writing,
   * because organizers may sort or insert rows at any time.
   */
  function locate(name: string, header: string, key: string): number {
    for (let attempt = 0; attempt < 2; attempt++) {
      const t = table(name);
      const want = key.toUpperCase();
      const same = (v: unknown) => cellText(v).toUpperCase() === want;
      const i = t.rows.findIndex((r) => same(get(t, r, header)));
      if (i >= 0 && same(t.tab.readCell(i + 2, t.col.get(header)! + 1))) return i;
      cache.delete(name);
    }
    throw new Error(`${name}: row not found: ${key}`);
  }

  function append(name: string, values: Record<string, unknown>) {
    // The Log only grows; appending to it needs its header, not its rows.
    const cached = cache.get(name);
    let t: Pick<Table, 'tab' | 'col'>;
    if (cached || name !== TAB.log) t = cached ?? table(name);
    else {
      const tab = book.tab(name);
      if (!tab) throw new Error(`Sheet "${name}" not found. Run Setup.`);
      t = { tab, col: headerIndex(name, tab.readRow(1), required[name] ?? []) };
    }
    const width = Math.max(...t.col.values()) + 1;
    const row: unknown[] = new Array(width).fill('');
    for (const [header, value] of Object.entries(values)) {
      const i = t.col.get(header);
      if (i !== undefined) row[i] = toCell(value);
    }
    t.tab.append(row);
    // `table()` above may have just loaded the tab, without this row.
    cache.get(name)?.rows.push(row);
  }

  function childFromRow(t: Table, r: unknown[]): Child | null {
    const code = cellText(get(t, r, 'code')).toUpperCase();
    const firstName = cellText(get(t, r, 'first_name'));
    const age = cellInt(get(t, r, 'age'));
    if (!code || !firstName || age === undefined) return null;
    const category = cellText(get(t, r, 'category')).toLowerCase();
    const opt = (h: string) => cellText(get(t, r, h)) || undefined;
    const wish: Child['wish'] = { bg: cellText(get(t, r, 'wish_bg')) };
    if (opt('wish_mk')) wish.mk = opt('wish_mk');
    if (opt('wish_en')) wish.en = opt('wish_en');
    const child: Child = {
      code,
      firstName,
      age,
      category: (CATEGORIES as readonly string[]).includes(category) ? (category as Category) : 'other',
      wish,
      published: cellBool(get(t, r, 'published')) === true,
      guardianConsent: cellBool(get(t, r, 'guardian_consent')) === true,
    };
    if (opt('first_name_latin')) child.firstNameLatin = opt('first_name_latin');
    if (opt('address')) child.address = opt('address');
    if (opt('internal_notes')) child.internalNotes = opt('internal_notes');
    return child;
  }

  function claimFromRow(t: Table, r: unknown[], rowNumber: number): Claim | null {
    const id = cellText(get(t, r, 'claim_id'));
    if (!id) return null;
    const status = cellText(get(t, r, 'status')).toLowerCase();
    if (!isStatus(status)) {
      problems.push(`Claims row ${rowNumber} (${id}): unknown status "${status}"`);
      return null;
    }
    const out: Record<string, unknown> = {};
    for (const [header, field, type] of CLAIM_COLUMNS) {
      const v = get(t, r, header);
      if (type === 'bool') out[field] = cellBool(v) === true;
      else if (type === 'int') out[field] = cellInt(v) ?? 0;
      else if (type === 'opt') {
        const s = cellText(v);
        if (s) out[field] = s;
      } else out[field] = cellText(v);
    }
    const claim = out as unknown as Claim;
    claim.status = status;
    claim.childCode = claim.childCode.toUpperCase();
    claim.email = claim.email.toLowerCase();
    if (!isLang(claim.lang)) claim.lang = 'bg';
    if (!(HANDOFF_MODES as readonly string[]).includes(claim.handoffMode)) claim.handoffMode = 'pickup' as HandoffMode;
    if (claim.lastNotifiedStatus && !isStatus(claim.lastNotifiedStatus)) delete claim.lastNotifiedStatus;
    return claim;
  }

  function claimCells(patch: Partial<Claim>): [string, unknown][] {
    return Object.entries(patch).map(([field, value]) => [CLAIM_HEADER_OF[field as keyof Claim], value ?? '']);
  }

  function childCells(patch: Partial<Child>): [string, unknown][] {
    const cells: [string, unknown][] = [];
    for (const [field, value] of Object.entries(patch)) {
      if (field === 'wish') {
        const w = value as Child['wish'];
        cells.push(['wish_bg', w.bg], ['wish_mk', w.mk ?? ''], ['wish_en', w.en ?? '']);
        continue;
      }
      const header = CHILD_FIELD_HEADER[field as keyof Child];
      if (header) cells.push([header, value ?? '']);
    }
    return cells;
  }

  function loadSettings(): Settings {
    const s = table(TAB.settings);
    const m = table(TAB.messages);
    const raw = parseSettings(s.rows.map((r) => ({ key: get(s, r, 'key'), value: get(s, r, 'value') })));
    raw.emailTexts = parseMessages(
      m.rows.map((r) => ({ kind: get(m, r, 'kind'), lang: get(m, r, 'lang'), subject: get(m, r, 'subject'), body: get(m, r, 'body') })),
    );
    return resolveSettings(raw);
  }

  function writeSettings(patch: Partial<Settings>) {
    const t = table(TAB.settings);
    for (const [key, value] of settingsCells(patch)) {
      const rows = t.rows.map((r, i) => [cellText(get(t, r, 'key')).toLowerCase(), i] as const).filter(([k]) => k === key);
      if (!rows.length) {
        append(TAB.settings, { key, value });
        continue;
      }
      // A list key may span several rows: the first row gets the whole value, the others are cleared.
      rows.forEach(([, i], n) => writeCells(t, i, [['value', n === 0 ? value : '']]));
    }
    if (patch.emailTexts) writeMessages(patch.emailTexts);
  }

  function writeMessages(texts: Settings['emailTexts']) {
    const t = table(TAB.messages);
    const seen = new Set<string>();
    t.rows.forEach((r, i) => {
      const kind = cellText(get(t, r, 'kind')).toLowerCase();
      const lang = cellText(get(t, r, 'lang')).toLowerCase();
      if (!isLang(lang)) return;
      const key = emailTextKey(kind, lang);
      seen.add(key);
      const text = texts[key];
      writeCells(t, i, [
        ['subject', text?.subject ?? ''],
        ['body', text?.body ?? ''],
      ]);
    });
    for (const [key, text] of Object.entries(texts)) {
      if (seen.has(key)) continue;
      const [kind, lang] = key.split('.');
      append(TAB.messages, { kind, lang, subject: text.subject, body: text.body });
    }
  }

  const repo: SheetRepo = {
    refresh() {
      // Settings and email texts stay cached: each Apps Script run starts empty anyway, and the
      // claim rules only need fresh children and claims.
      for (const name of [TAB.children, TAB.claims, TAB.log]) cache.delete(name);
      problems = [];
    },

    getSettings() {
      settings ??= loadSettings();
      return settings;
    },
    updateSettings(patch) {
      writeSettings(patch);
      settings = undefined;
    },

    listChildren() {
      const t = table(TAB.children);
      return t.rows.map((r) => childFromRow(t, r)).filter((c): c is Child => c !== null);
    },
    updateChild(code, patch) {
      const i = locate(TAB.children, 'code', code);
      writeCells(table(TAB.children), i, childCells(patch));
    },

    listClaims() {
      const t = table(TAB.claims);
      problems = [];
      return t.rows.map((r, i) => claimFromRow(t, r, i + 2)).filter((c): c is Claim => c !== null);
    },
    insertClaim(claim) {
      const values: Record<string, unknown> = {};
      for (const [header, value] of claimCells(claim)) values[header] = value;
      append(TAB.claims, values);
    },
    updateClaim(id, patch) {
      const i = locate(TAB.claims, 'claim_id', id);
      writeCells(table(TAB.claims), i, claimCells(patch));
    },

    log(entry: LogEntry) {
      append(TAB.log, {
        at: entry.at,
        level: entry.level,
        event: entry.event,
        claim_id: entry.claimId ?? '',
        detail: entry.detail ?? '',
      });
    },
    listLog() {
      const t = table(TAB.log);
      return t.rows
        .map((r): LogEntry => {
          const level = cellText(get(t, r, 'level'));
          const entry: LogEntry = {
            at: cellText(get(t, r, 'at')),
            level: level === 'error' || level === 'warn' ? level : 'info',
            event: cellText(get(t, r, 'event')),
          };
          const claimId = cellText(get(t, r, 'claim_id'));
          const detail = cellText(get(t, r, 'detail'));
          if (claimId) entry.claimId = claimId;
          if (detail) entry.detail = detail;
          return entry;
        })
        .filter((e) => e.at && e.event);
    },

    getMeta: (key) => meta.get(META_PREFIX + key),
    setMeta: (key, value) => meta.set(META_PREFIX + key, value),

    fillChildCodes() {
      const t = table(TAB.children);
      const prefix = repo.getSettings().childCodePrefix;
      const given: string[] = [];
      const known = t.rows.map((r) => ({ code: cellText(get(t, r, 'code')).toUpperCase() }));
      t.rows.forEach((r, i) => {
        if (known[i]!.code || !cellText(get(t, r, 'first_name'))) return;
        const code = nextChildCode(known, prefix);
        known[i]!.code = code;
        writeCells(t, i, [['code', code]]);
        given.push(code);
      });
      return given;
    },

    syncChildStates() {
      const t = table(TAB.children);
      const claims = repo.listClaims();
      const approval = repo.getSettings().organizerApproval;
      let changed = 0;
      t.rows.forEach((r, i) => {
        const code = cellText(get(t, r, 'code')).toUpperCase();
        if (!code) return;
        const state = childState(claims, code, approval);
        if (cellText(get(t, r, 'state')) !== state) {
          writeCells(t, i, [['state', state]]);
          changed++;
        }
      });
      return changed;
    },

    problems: () => problems.slice(),
  };
  return repo;
}
