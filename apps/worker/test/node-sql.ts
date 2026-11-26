import { DatabaseSync } from 'node:sqlite';
import type { Sql } from '../src/store/sql';

/** The Durable Object SQL API over Node's built-in SQLite, for tests. */
export function nodeSql(db = new DatabaseSync(':memory:')): Sql & { db: DatabaseSync } {
  return {
    db,
    exec(query: string, ...bindings: unknown[]) {
      const stmt = db.prepare(query);
      const rows = stmt.columns().length ? stmt.all(...(bindings as never[])) : (stmt.run(...(bindings as never[])), []);
      return { toArray: () => rows.map((r) => ({ ...r })) as never[] };
    },
  };
}
