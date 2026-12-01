import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Child, type Claim } from '@cw/core';
import { migrate } from '../src/store/sql';
import { SqlRepo } from '../src/store/sql-repo';
import { nodeSql } from './node-sql';

const child = (code: string): Child => ({
  code,
  firstName: 'Мария',
  age: 7,
  category: 'toy',
  wish: { bg: 'Кукла', en: 'A doll' },
  published: true,
  guardianConsent: true,
});

const claim = (id: string, childCode = 'CW-001'): Claim =>
  ({ id, childCode, createdAt: '2026-12-01T10:00:00Z', status: 'reserved', notifyAttempts: 0, resendLinks: false }) as Claim;

function repo() {
  const sql = nodeSql();
  migrate(sql);
  return { sql, repo: new SqlRepo(sql) };
}

describe('SqlRepo', () => {
  it('fills in default settings and stores partial updates per key', () => {
    const { sql, repo: r } = repo();
    expect(r.getSettings()).toEqual(DEFAULT_SETTINGS);
    r.updateSettings({ campaignOpen: false, childAddresses: ['A', 'A', ' B '] });
    const fresh = new SqlRepo(sql);
    expect(fresh.getSettings().campaignOpen).toBe(false);
    expect(fresh.getSettings().childAddresses).toEqual(['A', 'B']);
    expect(fresh.getSettings().deadline).toBe(DEFAULT_SETTINGS.deadline);
  });

  it('ignores unreadable settings values', () => {
    const { sql } = repo();
    sql.exec(`INSERT INTO settings (key, value) VALUES ('deadline', 'not json'), ('maxClaimsPerDonor', '"x"')`);
    const s = new SqlRepo(sql).getSettings();
    expect(s.deadline).toBe(DEFAULT_SETTINGS.deadline);
    expect(s.maxClaimsPerDonor).toBe(0);
  });

  it('keeps children and claims in insertion order and persists updates', () => {
    const { sql, repo: r } = repo();
    r.insertChild(child('CW-002'));
    r.insertChild(child('CW-001'));
    r.updateChild('CW-001', { address: 'ул. 1', code: 'XX-9' } as Partial<Child>);
    r.insertClaim(claim('C-1'));
    r.insertClaim(claim('C-2'));
    r.updateClaim('C-1', { status: 'confirmed', confirmedAt: '2026-12-02T00:00:00Z' });
    const fresh = new SqlRepo(sql);
    expect(fresh.listChildren().map((c) => c.code)).toEqual(['CW-002', 'CW-001']);
    expect(fresh.listChildren()[1]!.address).toBe('ул. 1');
    expect(fresh.listClaims().map((c) => [c.id, c.status])).toEqual([
      ['C-1', 'confirmed'],
      ['C-2', 'reserved'],
    ]);
  });

  it('rejects duplicates and unknown rows', () => {
    const { repo: r } = repo();
    r.insertChild(child('CW-001'));
    r.insertClaim(claim('C-1'));
    expect(() => r.insertChild(child('CW-001'))).toThrow();
    expect(() => r.insertClaim(claim('C-1'))).toThrow();
    expect(() => r.updateChild('CW-404', {})).toThrow();
    expect(() => r.updateClaim('C-404', {})).toThrow();
  });

  it('returns copies, so callers cannot change stored rows', () => {
    const { repo: r } = repo();
    r.insertChild(child('CW-001'));
    r.insertClaim(claim('C-1'));
    r.listChildren()[0]!.wish.bg = 'changed';
    r.listClaims()[0]!.status = 'delivered';
    r.getSettings().handoffModes.push('courier');
    expect(r.listChildren()[0]!.wish.bg).toBe('Кукла');
    expect(r.listClaims()[0]!.status).toBe('reserved');
    expect(r.getSettings().handoffModes).toEqual(['pickup']);
  });

  it('drops undefined fields the same way a reload does', () => {
    const { sql, repo: r } = repo();
    r.insertChild({ ...child('CW-001'), address: 'x' });
    r.updateChild('CW-001', { address: undefined });
    expect('address' in r.listChildren()[0]!).toBe(false);
    expect(new SqlRepo(sql).listChildren()[0]).toEqual(r.listChildren()[0]);
  });

  it('stores meta and the log, and trims the log', () => {
    const { repo: r } = repo();
    r.setMeta('a', '1');
    r.setMeta('a', '2');
    expect(r.getMeta('a')).toBe('2');
    expect(r.getMeta('b')).toBeUndefined();
    r.log({ at: '2026-12-01T00:00:00Z', level: 'error', event: 'x', claimId: 'C-1', detail: 'd' });
    r.log({ at: '2026-12-01T00:00:01Z', level: 'info', event: 'y' });
    expect(r.listLog()).toEqual([
      { at: '2026-12-01T00:00:00Z', level: 'error', event: 'x', claimId: 'C-1', detail: 'd' },
      { at: '2026-12-01T00:00:01Z', level: 'info', event: 'y' },
    ]);
    expect(r.recentLog(['warn', 'error'], 10).map((e) => e.event)).toEqual(['x']);
    for (let i = 0; i < 5100; i++) r.log({ at: 't', level: 'info', event: 'n' });
    r.trimLog();
    const n = r.listLog().length;
    expect(n).toBeGreaterThanOrEqual(4000);
    expect(n).toBeLessThanOrEqual(5000);
  });
});
