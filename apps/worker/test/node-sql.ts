import { DatabaseSync } from 'node:sqlite';
import type { Sql } from '../src/store/sql';

/** The Durable Object SQL API over Node's built-in SQLite, for tests. */
export function nodeSql(db = new DatabaseSync(':memory:')): Sql & { db: DatabaseSync } {
  return {
    db,
    exec(query: string, ...bindings: unknown[]) {
      // all() also runs statements that return no rows (CREATE, INSERT, UPDATE) and gives [] for them.
      const rows = db.prepare(query).all(...(bindings as never[]));
      return { toArray: () => rows.map((r) => ({ ...r })) as never[] };
    },
  };
}
