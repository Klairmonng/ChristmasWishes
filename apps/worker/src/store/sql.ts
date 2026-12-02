/**
 * The part of the Durable Object `ctx.storage.sql` API the store uses. Synchronous, like core's Repo port.
 * Tests pass an adapter over `node:sqlite` with the same shape.
 */
export type SqlValue = string | number | null | ArrayBuffer;

export interface SqlCursor<T> {
  toArray(): T[];
}

export interface Sql {
  exec<T extends Record<string, SqlValue> = Record<string, SqlValue>>(query: string, ...bindings: unknown[]): SqlCursor<T>;
}

/** Tables and indexes. Every statement is safe to run on every start. */
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS children (code TEXT PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS claims (id TEXT PRIMARY KEY, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     at TEXT NOT NULL,
     level TEXT NOT NULL,
     event TEXT NOT NULL,
     claim_id TEXT NOT NULL DEFAULT '',
     detail TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE INDEX IF NOT EXISTS log_level ON log (level, id)`,
  `CREATE TABLE IF NOT EXISTS outbox (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     created_at TEXT NOT NULL,
     channel TEXT NOT NULL,
     recipient TEXT NOT NULL,
     kind TEXT NOT NULL,
     subject TEXT NOT NULL DEFAULT '',
     html TEXT NOT NULL DEFAULT '',
     body TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL,
     attempts INTEGER NOT NULL DEFAULT 0,
     next_at INTEGER NOT NULL,
     last_error TEXT NOT NULL DEFAULT '',
     sent_at TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE INDEX IF NOT EXISTS outbox_due ON outbox (status, next_at)`,
  `CREATE TABLE IF NOT EXISTS email_bounces (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     received_at TEXT NOT NULL,
     at TEXT NOT NULL,
     email TEXT NOT NULL,
     event TEXT NOT NULL,
     kind TEXT NOT NULL DEFAULT '',
     reason TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE INDEX IF NOT EXISTS email_bounces_email ON email_bounces (email)`,
];

export function migrate(sql: Sql): void {
  for (const statement of SCHEMA) sql.exec(statement);
}
