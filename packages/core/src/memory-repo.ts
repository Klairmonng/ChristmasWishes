import type { Repo } from './ports';
import { resolveSettings } from './settings';
import type { Child, Claim, LogEntry, Settings } from './types';

export interface RepoData {
  settings: Settings;
  children: Child[];
  claims: Claim[];
  log: LogEntry[];
  meta: Record<string, string>;
}

const MAX_LOG = 2000;

/** In-memory Repo over a plain data object. Returns copies so callers can't mutate stored rows. */
export function createMemoryRepo(data: RepoData, onChange: () => void = () => {}): Repo {
  return {
    getSettings: () => resolveSettings(data.settings),
    updateSettings(patch) {
      Object.assign(data.settings, patch);
      onChange();
    },
    listChildren: () => data.children.map((c) => ({ ...c, wish: { ...c.wish } })),
    updateChild(code, patch) {
      const row = data.children.find((c) => c.code === code);
      if (!row) throw new Error(`child not found: ${code}`);
      Object.assign(row, patch);
      onChange();
    },
    listClaims: () => data.claims.map((c) => ({ ...c })),
    insertClaim(claim) {
      data.claims.push({ ...claim });
      onChange();
    },
    updateClaim(id, patch) {
      const row = data.claims.find((c) => c.id === id);
      if (!row) throw new Error(`claim not found: ${id}`);
      Object.assign(row, patch);
      onChange();
    },
    log(entry) {
      data.log.push(entry);
      if (data.log.length > MAX_LOG) data.log.splice(0, data.log.length - MAX_LOG);
      onChange();
    },
    listLog: () => data.log.slice(),
    getMeta: (key) => data.meta[key],
    setMeta(key, value) {
      data.meta[key] = value;
      onChange();
    },
  };
}
