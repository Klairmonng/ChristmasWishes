import { resolveSettings, type Child, type Claim, type LogEntry, type Repo, type Settings } from '@cw/core';
import type { Sql } from './sql';

const MAX_LOG = 5000;
const KEEP_LOG = 4000;

/** Drops keys whose value is undefined, so the cached row equals what a reload from SQL would give. */
function compact<T extends object>(row: T): T {
  for (const key of Object.keys(row) as (keyof T)[]) if (row[key] === undefined) delete row[key];
  return row;
}

const copyChild = (c: Child): Child => ({ ...c, wish: { ...c.wish } });

/**
 * Repo over the Durable Object's SQLite database.
 *
 * Only this object writes to the database (a Durable Object handles one request at a time), so rows are
 * read once and then served from memory; every change is written to SQL first and then to memory.
 * Callers get copies and can't change cached rows.
 */
export class SqlRepo implements Repo {
  private settingsCache: Record<string, unknown> | null = null;
  private childrenCache: Map<string, Child> | null = null;
  private claimsCache: Map<string, Claim> | null = null;
  private metaCache: Map<string, string> | null = null;
  private logInserts = 0;

  constructor(private readonly sql: Sql) {}

  /** Forget cached rows (after a failed write, or in tests). */
  reload(): void {
    this.settingsCache = this.childrenCache = this.claimsCache = this.metaCache = null;
  }

  private write(fn: () => void): void {
    try {
      fn();
    } catch (e) {
      this.reload();
      throw e;
    }
  }

  // Settings: one row per key, JSON values. Missing or odd values are fixed by resolveSettings.
  private rawSettings(): Record<string, unknown> {
    if (!this.settingsCache) {
      const out: Record<string, unknown> = {};
      for (const row of this.sql.exec<{ key: string; value: string }>('SELECT key, value FROM settings').toArray()) {
        try {
          out[row.key] = JSON.parse(row.value);
        } catch {
          /* unreadable value: the default is used */
        }
      }
      this.settingsCache = out;
    }
    return this.settingsCache;
  }

  getSettings(): Settings {
    // Cloned after resolving: defaults share arrays with DEFAULT_SETTINGS.
    return structuredClone(resolveSettings(this.rawSettings() as Partial<Settings>));
  }

  updateSettings(patch: Partial<Settings>): void {
    const raw = this.rawSettings();
    this.write(() => {
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) {
          this.sql.exec('DELETE FROM settings WHERE key = ?', key);
          delete raw[key];
        } else {
          this.sql.exec(
            'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
            key,
            JSON.stringify(value),
          );
          raw[key] = structuredClone(value);
        }
      }
    });
  }

  // Children, in the order they were added.
  private children(): Map<string, Child> {
    if (!this.childrenCache) {
      const rows = this.sql.exec<{ code: string; data: string }>('SELECT code, data FROM children ORDER BY rowid').toArray();
      this.childrenCache = new Map(rows.map((r) => [r.code, { ...(JSON.parse(r.data) as Child), code: r.code }]));
    }
    return this.childrenCache;
  }

  listChildren(): Child[] {
    return [...this.children().values()].map(copyChild);
  }

  insertChild(child: Child): void {
    const map = this.children();
    if (map.has(child.code)) throw new Error(`child exists: ${child.code}`);
    const row = compact(copyChild(child));
    this.write(() => {
      this.sql.exec('INSERT INTO children (code, data) VALUES (?, ?)', row.code, JSON.stringify(row));
      map.set(row.code, row);
    });
  }

  /** The code can't change: it is printed on gift labels and stored in claims. */
  updateChild(code: string, patch: Partial<Child>): void {
    const map = this.children();
    const current = map.get(code);
    if (!current) throw new Error(`child not found: ${code}`);
    const next = compact({ ...current, ...structuredClone(patch), code });
    this.write(() => {
      this.sql.exec('UPDATE children SET data = ? WHERE code = ?', JSON.stringify(next), code);
      map.set(code, next);
    });
  }

  // Claims, in the order they were made.
  private claims(): Map<string, Claim> {
    if (!this.claimsCache) {
      const rows = this.sql.exec<{ id: string; data: string }>('SELECT id, data FROM claims ORDER BY rowid').toArray();
      this.claimsCache = new Map(rows.map((r) => [r.id, { ...(JSON.parse(r.data) as Claim), id: r.id }]));
    }
    return this.claimsCache;
  }

  listClaims(): Claim[] {
    return [...this.claims().values()].map((c) => ({ ...c }));
  }

  insertClaim(claim: Claim): void {
    const map = this.claims();
    if (map.has(claim.id)) throw new Error(`claim exists: ${claim.id}`);
    const row = compact({ ...claim });
    this.write(() => {
      this.sql.exec('INSERT INTO claims (id, data) VALUES (?, ?)', row.id, JSON.stringify(row));
      map.set(row.id, row);
    });
  }

  updateClaim(id: string, patch: Partial<Claim>): void {
    const map = this.claims();
    const current = map.get(id);
    if (!current) throw new Error(`claim not found: ${id}`);
    const next = compact({ ...current, ...patch, id });
    this.write(() => {
      this.sql.exec('UPDATE claims SET data = ? WHERE id = ?', JSON.stringify(next), id);
      map.set(id, next);
    });
  }

  // Log: append-only, trimmed to the newest rows.
  log(entry: LogEntry): void {
    this.sql.exec(
      'INSERT INTO log (at, level, event, claim_id, detail) VALUES (?, ?, ?, ?, ?)',
      entry.at,
      entry.level,
      entry.event,
      entry.claimId ?? '',
      entry.detail ?? '',
    );
    if (++this.logInserts % 100 === 0) this.trimLog();
  }

  trimLog(): void {
    const [row] = this.sql.exec<{ n: number; top: number | null }>('SELECT COUNT(*) AS n, MAX(id) AS top FROM log').toArray();
    if (row && row.top !== null && row.n > MAX_LOG) this.sql.exec('DELETE FROM log WHERE id <= ?', row.top - KEEP_LOG);
  }

  listLog(): LogEntry[] {
    return this.sql
      .exec<{ at: string; level: string; event: string; claim_id: string; detail: string }>(
        'SELECT at, level, event, claim_id, detail FROM log ORDER BY id',
      )
      .toArray()
      .map(toLogEntry);
  }

  /** Newest first. */
  recentLog(levels: LogEntry['level'][], limit: number): LogEntry[] {
    const marks = levels.map(() => '?').join(', ');
    return this.sql
      .exec<{ at: string; level: string; event: string; claim_id: string; detail: string }>(
        `SELECT at, level, event, claim_id, detail FROM log WHERE level IN (${marks}) ORDER BY id DESC LIMIT ?`,
        ...levels,
        limit,
      )
      .toArray()
      .map(toLogEntry);
  }

  /** How many log lines there are: all of them, warnings and errors, and lines with one of `events`. */
  logCounts(events: readonly string[]): { all: number; problems: number; events: number } {
    const marks = events.map(() => '?').join(', ');
    const [row] = this.sql
      .exec<{ all_: number; problems: number | null; events: number | null }>(
        `SELECT COUNT(*) AS all_, SUM(level IN ('warn', 'error')) AS problems, SUM(${events.length ? `event IN (${marks})` : '0'}) AS events FROM log`,
        ...events,
      )
      .toArray();
    return { all: row?.all_ ?? 0, problems: row?.problems ?? 0, events: row?.events ?? 0 };
  }

  /** Deletes all children, claims, settings and log lines, and every meta key except `keepMeta`. */
  clearAll(keepMeta: string[] = []): void {
    this.write(() => {
      for (const table of ['children', 'claims', 'settings', 'log'] as const) this.sql.exec(`DELETE FROM ${table}`);
      if (keepMeta.length) this.sql.exec(`DELETE FROM meta WHERE key NOT IN (${keepMeta.map(() => '?').join(', ')})`, ...keepMeta);
      else this.sql.exec('DELETE FROM meta');
    });
    this.reload();
  }

  /** Newest first, only these events. */
  recentEvents(events: readonly string[], limit: number): LogEntry[] {
    if (!events.length) return [];
    const marks = events.map(() => '?').join(', ');
    return this.sql
      .exec<{ at: string; level: string; event: string; claim_id: string; detail: string }>(
        `SELECT at, level, event, claim_id, detail FROM log WHERE event IN (${marks}) ORDER BY id DESC LIMIT ?`,
        ...events,
        limit,
      )
      .toArray()
      .map(toLogEntry);
  }

  private meta(): Map<string, string> {
    if (!this.metaCache) {
      const rows = this.sql.exec<{ key: string; value: string }>('SELECT key, value FROM meta').toArray();
      this.metaCache = new Map(rows.map((r) => [r.key, r.value]));
    }
    return this.metaCache;
  }

  getMeta(key: string): string | undefined {
    return this.meta().get(key);
  }

  setMeta(key: string, value: string): void {
    const map = this.meta();
    this.write(() => {
      this.sql.exec(
        'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
        key,
        value,
      );
      map.set(key, value);
    });
  }
}

function toLogEntry(r: { at: string; level: string; event: string; claim_id: string; detail: string }): LogEntry {
  return {
    at: r.at,
    level: r.level as LogEntry['level'],
    event: r.event,
    ...(r.claim_id ? { claimId: r.claim_id } : {}),
    ...(r.detail ? { detail: r.detail } : {}),
  };
}
