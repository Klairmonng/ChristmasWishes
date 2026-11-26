import { beforeEach, describe, expect, it } from 'vitest';
import { clearAccessKeyCache, verifyAccess, type AccessConfig } from '../src/admin/access';

const TEAM = 'team.cloudflareaccess.com';
const AUD = 'a'.repeat(64);
const cfg: AccessConfig = { teamDomain: TEAM, aud: AUD, allowed: [] };

const b64url = (bytes: Uint8Array | string) =>
  btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function keyPair() {
  return crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
}

async function sign(key: CryptoKey, payload: Record<string, unknown>, kid = 'k1') {
  const head = b64url(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

let pair: CryptoKeyPair;
let calls = 0;
let certsFetch: typeof fetch;
const now = Date.UTC(2026, 11, 1) ;
const good = () => ({ aud: [AUD], iss: `https://${TEAM}`, email: 'Org@Example.org', exp: now / 1000 + 600, nbf: now / 1000 - 10 });

beforeEach(async () => {
  clearAccessKeyCache();
  pair = await keyPair();
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  calls = 0;
  certsFetch = (async (url: string) => {
    calls++;
    expect(url).toBe(`https://${TEAM}/cdn-cgi/access/certs`);
    return new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'k1' }] }));
  }) as unknown as typeof fetch;
});

describe('verifyAccess', () => {
  it('accepts a valid token and returns the email', async () => {
    const r = await verifyAccess(await sign(pair.privateKey, good()), cfg, certsFetch, now);
    expect(r).toEqual({ ok: true, identity: 'Org@Example.org' });
    await verifyAccess(await sign(pair.privateKey, good()), cfg, certsFetch, now);
    expect(calls).toBe(1); // keys are cached
  });

  it('fails closed without configuration or token', async () => {
    const token = await sign(pair.privateKey, good());
    expect((await verifyAccess(token, { ...cfg, aud: '' }, certsFetch, now)).ok).toBe(false);
    expect((await verifyAccess(token, { ...cfg, teamDomain: '' }, certsFetch, now)).ok).toBe(false);
    expect((await verifyAccess(null, cfg, certsFetch, now)).ok).toBe(false);
    expect((await verifyAccess('abc', cfg, certsFetch, now)).ok).toBe(false);
  });

  it('rejects wrong audience, issuer, expired tokens and foreign signatures', async () => {
    const other = await keyPair();
    const cases = [
      await sign(pair.privateKey, { ...good(), aud: ['b'.repeat(64)] }),
      await sign(pair.privateKey, { ...good(), iss: 'https://evil.cloudflareaccess.com' }),
      await sign(pair.privateKey, { ...good(), exp: now / 1000 - 3600 }),
      await sign(pair.privateKey, { ...good(), nbf: now / 1000 + 3600 }),
      await sign(other.privateKey, good()),
      await sign(pair.privateKey, good(), 'unknown'),
    ];
    for (const token of cases) expect((await verifyAccess(token, cfg, certsFetch, now)).ok).toBe(false);
  });

  it('rejects a changed payload', async () => {
    const [h, , s] = (await sign(pair.privateKey, good())).split('.');
    const forged = `${h}.${b64url(JSON.stringify({ ...good(), email: 'attacker@example.com' }))}.${s}`;
    expect((await verifyAccess(forged, cfg, certsFetch, now)).ok).toBe(false);
  });

  it('applies ADMIN_EMAILS', async () => {
    const token = await sign(pair.privateKey, good());
    expect((await verifyAccess(token, { ...cfg, allowed: ['@example.org'] }, certsFetch, now)).ok).toBe(true);
    expect((await verifyAccess(token, { ...cfg, allowed: ['org@example.org'] }, certsFetch, now)).ok).toBe(true);
    expect((await verifyAccess(token, { ...cfg, allowed: ['someone@else.org'] }, certsFetch, now)).ok).toBe(false);
  });

  it('accepts the team domain written as a URL', async () => {
    const token = await sign(pair.privateKey, good());
    expect((await verifyAccess(token, { ...cfg, teamDomain: `https://${TEAM}/` }, certsFetch, now)).ok).toBe(true);
  });
});
