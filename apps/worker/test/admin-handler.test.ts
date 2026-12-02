import { beforeEach, describe, expect, it } from 'vitest';
import { clearAccessKeyCache } from '../src/admin/access';
import { handleAdmin, isLocalRequest } from '../src/admin/handler';
import type { Env } from '../src/env';
import { adminStore, newCore, offerPayload } from './store-helpers';

const TEAM = 'team.cloudflareaccess.com';
const AUD = 'a'.repeat(64);
const SITE = 'https://wishes.example.org';

const b64url = (bytes: Uint8Array | string) =>
  btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

let pair: CryptoKeyPair;
let certsFetch: typeof fetch;

async function token(email: string, over: Record<string, unknown> = {}) {
  const now = Date.now() / 1000;
  const head = b64url(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, email, exp: now + 600, nbf: now - 10, ...over }));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

beforeEach(async () => {
  clearAccessKeyCache();
  pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  certsFetch = (async () => new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'k1' }] }))) as unknown as typeof fetch;
});

const localEnv = { ENVIRONMENT: 'local', BACKEND: 'do' } as Env;
const prodEnv = (over: Partial<Env> = {}) =>
  ({ ENVIRONMENT: 'production', BACKEND: 'do', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ADMIN_EMAILS: 'org@example.org', ...over }) as Env;

function setup(local = false) {
  const { core } = newCore({ localTools: local, siteUrl: local ? 'http://localhost:8787' : SITE });
  let changes = 0;
  const run = (req: Request, env: Env) =>
    handleAdmin(req, env, { store: () => adminStore(core), fetch: certsFetch, onChange: async () => void changes++ });
  return { core, run, changes: () => changes };
}

const formPost = (url: string, body: string, headers: Record<string, string> = {}) =>
  new Request(url, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: new URL(url).origin, ...headers },
  });

describe('local testing without a login', () => {
  it('opens /admin on this computer only', async () => {
    const { run } = setup(true);
    expect((await run(new Request('http://localhost:8787/admin'), localEnv)).status).toBe(200);
    expect((await run(new Request('http://127.0.0.1:8787/admin'), localEnv)).status).toBe(200);
    expect((await run(new Request('http://[::1]:8787/admin'), localEnv)).status).toBe(200);
  });

  it('stays closed from the network, through tunnels and proxies', async () => {
    const { run } = setup(true);
    const refused = [
      new Request('http://192.168.1.20:8787/admin'),
      new Request('https://random-words.trycloudflare.com/admin'),
      new Request('http://localhost:8787/admin', { headers: { 'CF-Connecting-IP': '203.0.113.9' } }),
      new Request('http://localhost:8787/admin', { headers: { 'X-Forwarded-For': '203.0.113.9' } }),
      new Request('http://localhost:8787/admin', { headers: { 'Cf-Ray': '8f00000000000000-SOF' } }),
      new Request('http://localhost:8787/admin', { headers: { 'Cdn-Loop': 'cloudflare' } }),
      new Request('http://localhost:8787/admin', { headers: { Forwarded: 'for=203.0.113.9' } }),
    ];
    for (const req of refused) {
      const res = await run(req, localEnv);
      expect(res.status, req.url).toBe(403);
      // Visitors through a tunnel see the live site's message, not how the test setup is configured.
      expect(await res.text(), req.url).not.toMatch(/ACCESS_|AUD|not configured/);
    }
    expect(isLocalRequest(new Request('http://localhost:8787/admin', { headers: { 'CF-Connecting-IP': '127.0.0.1' } }))).toBe(true);
  });

  it('needs the Access login once ACCESS_AUD is set, and never outside local', async () => {
    const { run } = setup(true);
    expect((await run(new Request('http://localhost:8787/admin'), { ...localEnv, ACCESS_AUD: AUD, ACCESS_TEAM_DOMAIN: TEAM })).status).toBe(403);
    for (const env of ['production', 'staging', '']) {
      expect((await run(new Request('http://localhost:8787/admin'), { ...localEnv, ENVIRONMENT: env })).status).toBe(403);
    }
  });
});

describe('live site: Cloudflare Access', () => {
  it('lets a listed organizer in, with security headers', async () => {
    const { run } = setup();
    const res = await run(new Request(`${SITE}/admin`, { headers: { 'Cf-Access-Jwt-Assertion': await token('Org@Example.org') } }), prodEnv());
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Signed in as <b>Org@Example.org</b>');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(res.headers.get('Content-Security-Policy')).not.toContain('script-src');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Strict-Transport-Security')).toContain('max-age=');
    expect(res.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
    // `no-referrer` would make strict browsers send `Origin: null` on the page's own forms.
    expect(res.headers.get('Referrer-Policy')).toBe('same-origin');
  });

  it('opens one tab at a time, chosen with ?tab=, with the same security headers', async () => {
    const { run, core } = setup();
    core.repo.log({ at: new Date().toISOString(), level: 'error', event: 'send_broke', detail: '<img src=x>' });
    core.repo.log({ at: new Date().toISOString(), level: 'info', event: 'quiet_line' });
    const jwt = await token('org@example.org');
    const get = (query: string) => run(new Request(`${SITE}/admin${query}`, { headers: { 'Cf-Access-Jwt-Assertion': jwt } }), prodEnv());

    const log = await get('?tab=log');
    expect(log.status).toBe(200);
    expect(log.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    const logHtml = await log.text();
    expect(logHtml).toContain('<section id="log"');
    expect(logHtml).not.toContain('<section id="claims"');
    expect(logHtml).toContain('send_broke');
    expect(logHtml).toContain('&lt;img src=x&gt;');
    expect(logHtml).not.toContain('quiet_line');
    expect(logHtml).toContain('href="/cdn-cgi/access/logout"');
    expect(await (await get('?tab=log&log=all')).text()).toContain('quiet_line');

    // Unknown values fall back to the claims tab, and nothing from the query string is echoed.
    const odd = await (await get('?tab=%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E&status=%3Cb%3E')).text();
    expect(odd).toContain('<section id="claims"');
    expect(odd).not.toMatch(/<script|alert\(1\)|&lt;b&gt;/);
  });

  it('refuses without a token, without ADMIN_EMAILS, and for people not listed', async () => {
    const { run } = setup();
    const get = async (email: string | null, env: Env) =>
      (await run(new Request(`${SITE}/admin`, email ? { headers: { 'Cf-Access-Jwt-Assertion': await token(email) } } : {}), env)).status;
    expect(await get(null, prodEnv())).toBe(403);
    expect(await get('org@example.org', prodEnv({ ADMIN_EMAILS: '' }))).toBe(403);
    expect(await get('org@example.org', prodEnv({ ADMIN_EMAILS: ' , ; ' }))).toBe(403);
    expect(await get('stranger@example.com', prodEnv())).toBe(403);
    expect(await get('a@sub.example.org', prodEnv({ ADMIN_EMAILS: '@example.org' }))).toBe(403);
    expect(await get('b@example.org', prodEnv({ ADMIN_EMAILS: '@example.org' }))).toBe(200);
  });

  it('ignores whole free mail providers in ADMIN_EMAILS', async () => {
    const { run } = setup();
    const env = prodEnv({ ADMIN_EMAILS: '@gmail.com, @ABV.bg, maria@gmail.com' });
    const get = async (email: string) =>
      (await run(new Request(`${SITE}/admin`, { headers: { 'Cf-Access-Jwt-Assertion': await token(email) } }), env)).status;
    expect(await get('anyone@gmail.com')).toBe(403);
    expect(await get('anyone@abv.bg')).toBe(403);
    expect(await get('maria@gmail.com')).toBe(200);
  });

  it('does not tell strangers why they were refused', async () => {
    const { run } = setup();
    const body = await (await run(new Request(`${SITE}/admin`), prodEnv())).text();
    expect(body).not.toMatch(/ADMIN_EMAILS|Access token|AUD|team/i);
  });

  it('requires Access even on a localhost address', async () => {
    const { run } = setup();
    expect((await run(new Request('http://localhost:8787/admin'), prodEnv())).status).toBe(403);
  });
});

describe('form posts', () => {
  async function ready() {
    const s = setup();
    const jwt = await token('org@example.org');
    const csrf = await s.core.csrfToken('org@example.org');
    s.core.call('createClaim', offerPayload(s.core));
    const id = s.core.repo.listClaims()[0]!.id;
    const post = (body: string, headers: Record<string, string> = {}, path = `/admin/claims/${id}/approve`) =>
      s.run(formPost(`${SITE}${path}`, body, { 'Cf-Access-Jwt-Assertion': jwt, ...headers }), prodEnv());
    const status = () => s.core.repo.listClaims()[0]!.status;
    return { ...s, csrf, post, status };
  }

  it('applies a valid form and goes back to its tab', async () => {
    const { post, csrf, status, changes } = await ready();
    const res = await post(`csrf=${csrf}`);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/admin?tab=queue');
    expect(status()).toBe('confirmed');
    expect(changes()).toBe(1);
  });

  it('saving a claim keeps the status filter it was sent from', async () => {
    const { post, csrf, status, core } = await ready();
    const id = core.repo.listClaims()[0]!.id;
    const res = await post(`csrf=${csrf}&status=confirmed`, {}, `/admin/claims/${id}?status=pending`);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/admin?tab=claims&status=pending');
    expect(status()).toBe('confirmed');
    // Only known values go into the redirect.
    const odd = await post(`csrf=${csrf}`, {}, `/admin/claims/${id}?status=%2F%2Fevil.example&tab=log&next=https://evil.example`);
    expect(odd.headers.get('Location')).toBe('/admin?tab=claims');
  });

  it('accepts Sec-Fetch-Site same-origin when the browser sends no Origin', async () => {
    const { run, csrf, status, core } = await ready();
    const id = core.repo.listClaims()[0]!.id;
    const req = new Request(`${SITE}/admin/claims/${id}/approve`, {
      method: 'POST',
      body: `csrf=${csrf}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Sec-Fetch-Site': 'same-origin', 'Cf-Access-Jwt-Assertion': await token('org@example.org') },
    });
    expect((await run(req, prodEnv())).status).toBe(303);
    expect(status()).toBe('confirmed');
  });

  it('accepts Origin: null when the browser says the form is from this site (Firefox with a strict referrer policy)', async () => {
    const { post, csrf, status } = await ready();
    expect((await post(`csrf=${csrf}`, { Origin: 'null', 'Sec-Fetch-Site': 'same-origin' })).status).toBe(303);
    expect(status()).toBe('confirmed');
  });

  it('refuses forms from other sites, other formats, huge bodies and bad tokens', async () => {
    const { post, csrf, status, changes, core } = await ready();
    expect((await post(`csrf=${csrf}`, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(`csrf=${csrf}`, { Origin: 'null' })).status).toBe(403);
    expect((await post(`csrf=${csrf}`, { Origin: 'null', 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await post(`csrf=${csrf}`, { Origin: 'null', 'Sec-Fetch-Site': 'same-site' })).status).toBe(403);
    expect((await post(`csrf=${csrf}`, { Origin: 'http://wishes.example.org' })).status).toBe(403);
    expect((await post(`csrf=${csrf}`, { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await post(`csrf=${csrf}`, { 'Content-Type': 'multipart/form-data; boundary=x' })).status).toBe(415);
    expect((await post(`csrf=${csrf}&x=${'a'.repeat(200_001)}`)).status).toBe(413);
    expect((await post('')).status).toBe(403);
    expect((await post(`csrf=${'0'.repeat(64)}`)).status).toBe(403);
    expect((await post(`csrf=${await core.csrfToken('other@example.org')}`)).status).toBe(403);
    expect(status()).not.toBe('confirmed');
    expect(changes()).toBe(0);
  });

  it('refuses GET and other methods for changes', async () => {
    const { run, core, status } = await ready();
    const id = core.repo.listClaims()[0]!.id;
    const jwt = await token('org@example.org');
    for (const method of ['GET', 'PUT', 'DELETE']) {
      await run(new Request(`${SITE}/admin/claims/${id}/approve`, { method, headers: { 'Cf-Access-Jwt-Assertion': jwt } }), prodEnv());
    }
    expect(status()).not.toBe('confirmed');
  });
});

describe('downloads and previews', () => {
  it('logs CSV downloads with who made them', async () => {
    const { run, core } = setup();
    const res = await run(new Request(`${SITE}/admin/export/claims.csv`, { headers: { 'Cf-Access-Jwt-Assertion': await token('org@example.org') } }), prodEnv());
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; filename="claims-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(core.repo.listLog().at(-1)).toMatchObject({ event: 'data_exported', detail: 'claims.csv (org@example.org)' });
  });

  it('shows email previews in a sandbox without scripts or remote images', async () => {
    const { run } = setup();
    const res = await run(new Request(`${SITE}/admin/email-preview/confirmed/bg`, { headers: { 'Cf-Access-Jwt-Assertion': await token('org@example.org') } }), prodEnv());
    expect(res.status).toBe(200);
    const csp = res.headers.get('Content-Security-Policy')!;
    expect(csp).toContain('sandbox');
    expect(csp).toContain('img-src data:');
    expect(csp).not.toMatch(/script-src|https:/);
  });

  it('keeps no sent messages to view on the live site', async () => {
    const { run, core } = setup();
    core.call('createClaim', offerPayload(core));
    const id = core.outbox.recent(1)[0]!.id;
    const res = await run(new Request(`${SITE}/admin/outbox/${id}`, { headers: { 'Cf-Access-Jwt-Assertion': await token('org@example.org') } }), prodEnv());
    expect(res.status).toBe(404);
  });
});
