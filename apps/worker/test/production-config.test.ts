import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS deploy script without type declarations
import { parseJsonc, productionProblems } from '../scripts/check-production-config.mjs';
import { setupProblems, storeConfig } from '../src/store/config';
import type { Env } from '../src/env';
import { newCore } from './store-helpers';

const FILLED = {
  workers_dev: false,
  routes: [{ pattern: 'misiadobro.org', custom_domain: true }],
  vars: {
    SITE_URL: 'https://misiadobro.org',
    TURNSTILE_SITEKEY: '0x4AAAAAAAreal',
    ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com',
    ACCESS_AUD: 'abc123',
    ADMIN_EMAILS: 'maria@example.org',
    EMAIL_FROM: 'koleda@misiadobro.org',
    EMAIL_ALLOWLIST: '',
  },
};
const config = (production: object) => ({ env: { production } });

describe('deploy check (scripts/check-production-config.mjs)', () => {
  it('reads the real wrangler.jsonc and finds its placeholders', () => {
    const real = parseJsonc(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
    expect(real.env.production.build.command).toContain('check-production-config');
    const problems: string[] = productionProblems(real);
    expect(problems.some((p) => p.startsWith('routes.0.pattern'))).toBe(true);
    expect(problems.some((p) => p.startsWith('vars.TURNSTILE_SITEKEY'))).toBe(true);
  });

  it('passes a filled-in production config', () => {
    expect(productionProblems(config(FILLED))).toEqual([]);
  });

  it('stops on placeholders, test keys, empty admin list and workers.dev', () => {
    const bad = { ...FILLED, workers_dev: true, vars: { ...FILLED.vars, TURNSTILE_SITEKEY: '1x00000000000000000000AA', ADMIN_EMAILS: ' ', EMAIL_FROM: 'PASTE-SENDER-EMAIL', SITE_URL: 'misiadobro.org' } };
    const problems: string[] = productionProblems(config(bad));
    expect(problems.join('\n')).toMatch(/TURNSTILE_SITEKEY is a Cloudflare test key/);
    expect(problems.join('\n')).toMatch(/ADMIN_EMAILS is empty/);
    expect(problems.join('\n')).toMatch(/EMAIL_FROM still says/);
    expect(problems.join('\n')).toMatch(/SITE_URL must be/);
    expect(problems.join('\n')).toMatch(/workers_dev/);
    expect(productionProblems({})).toHaveLength(1);
  });

  it('parses comments and trailing commas, but not inside strings', () => {
    expect(parseJsonc('{ // note\n "a": "x // y", /* b */ "c": [1, 2,], }')).toEqual({ a: 'x // y', c: [1, 2] });
  });
});

describe('setup warnings on /admin', () => {
  const env = (over: Partial<Env>) => ({ ENVIRONMENT: 'production', TURNSTILE_SITEKEY: '0x4AAAAAAAreal', TURNSTILE_SECRET: 's3cret', ...over }) as Env;

  it('says nothing on a filled-in live site or locally', () => {
    expect(setupProblems(env({}))).toEqual([]);
    expect(setupProblems(env({ ENVIRONMENT: 'local', TURNSTILE_SITEKEY: 'PASTE-X', TURNSTILE_SECRET: '' }))).toEqual([]);
  });

  it('names placeholders, a test or missing site key and a missing secret, never values', () => {
    const problems = setupProblems(env({ SITE_URL: 'https://PASTE-YOUR-DOMAIN', TURNSTILE_SITEKEY: 'PASTE-TURNSTILE-SITE-KEY', TURNSTILE_SECRET: '' }));
    const all = problems.join('\n');
    expect(all).toMatch(/SITE_URL is not filled in/);
    expect(all).toMatch(/TURNSTILE_SITEKEY is not filled in/);
    expect(all).toMatch(/TURNSTILE_SECRET is not set/);
    expect(setupProblems(env({ TURNSTILE_SITEKEY: '1x00000000000000000000AA' })).join()).toMatch(/test key/);
    expect(setupProblems(env({ BREVO_API_KEY: 'PASTE-xkeysib-123' })).join()).not.toContain('xkeysib');
  });

  it('shows them at the top of the admin page', () => {
    const cfg = storeConfig(env({ TURNSTILE_SECRET: '' }));
    const { core } = newCore({ setupProblems: cfg.setupProblems });
    expect(core.configWarnings().join()).toMatch(/TURNSTILE_SECRET is not set/);
  });

  it('warns while Alert email is empty in Settings', () => {
    const empty = newCore({}, {}, { seed: false }).core;
    expect(empty.configWarnings().join()).toMatch(/Alert email is empty/);
    const filled = newCore().core; // test data fills in an alert address
    expect(filled.configWarnings().join()).not.toMatch(/Alert email/);
  });
});
