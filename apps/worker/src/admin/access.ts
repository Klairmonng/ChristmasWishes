/**
 * Checks the Cloudflare Access token on every /admin request, so /admin stays closed even when Access is
 * switched off or set up for the wrong address (for example the workers.dev address).
 * https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
 */
export interface AccessConfig {
  /** myteam.cloudflareaccess.com */
  teamDomain: string;
  /** The Access application's Application Audience (AUD) tag. */
  aud: string;
  /** Emails or @domains allowed in. Empty: whoever Access lets in (local testing only, see `requireAllowed`). */
  allowed: string[];
  /**
   * Refuse everyone while `allowed` is empty. On for the live site, so a too-wide Access policy
   * (for example "everyone with a one-time PIN") can't open /admin on its own.
   */
  requireAllowed?: boolean;
}

/**
 * Free mail providers. "@gmail.com" in ADMIN_EMAILS would let in everyone with a Gmail address,
 * so such entries are ignored; list those organizers one by one instead.
 */
export const PUBLIC_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com',
  'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.net',
  'gmx.de', 'web.de', 'mail.com', 'zoho.com', 'yandex.com', 'yandex.ru', 'mail.ru', 'abv.bg', 'mail.bg', 'dir.bg',
]);

/** ADMIN_EMAILS without entries that would let in a whole free mail provider. */
export const adminAllowlist = (entries: string[]) =>
  entries.filter((e) => !(e.startsWith('@') && PUBLIC_MAIL_DOMAINS.has(e.slice(1))));

export type AccessResult = { ok: true; identity: string } | { ok: false; reason: string };

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

const LEEWAY_S = 60;
const KEYS_TTL_MS = 3_600_000;
const REFETCH_MIN_MS = 30_000;
const keyCache = new Map<string, { keys: Map<string, CryptoKey>; fetchedAt: number }>();

export const normalizeTeamDomain = (v: string) =>
  v.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase();

function b64urlBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const b64urlJson = (s: string) => JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as Record<string, unknown>;

async function fetchKeys(team: string, fetchFn: typeof fetch): Promise<Map<string, CryptoKey>> {
  const res = await fetchFn(`https://${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`certs ${res.status}`);
  const body = (await res.json()) as { keys?: Jwk[] };
  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys ?? []) {
    if (jwk.kty !== 'RSA' || !jwk.kid) continue;
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    keys.set(jwk.kid, key);
  }
  return keys;
}

async function keyFor(team: string, kid: string, fetchFn: typeof fetch, now: number): Promise<CryptoKey | undefined> {
  const cached = keyCache.get(team);
  const fresh = cached && now - cached.fetchedAt < KEYS_TTL_MS;
  if (fresh && cached.keys.has(kid)) return cached.keys.get(kid);
  // Unknown key id: Access may have rotated its keys. Fetch again, but not on every request.
  if (cached && now - cached.fetchedAt < REFETCH_MIN_MS) return cached.keys.get(kid);
  const keys = await fetchKeys(team, fetchFn);
  keyCache.set(team, { keys, fetchedAt: now });
  return keys.get(kid);
}

/** For tests. */
export const clearAccessKeyCache = () => keyCache.clear();

export function emailAllowed(allowed: string[], email: string): boolean {
  if (!allowed.length) return true;
  const e = email.toLowerCase();
  return allowed.some((a) => (a.startsWith('@') ? e.endsWith(a) : e === a));
}

export async function verifyAccess(
  token: string | null,
  cfg: AccessConfig,
  fetchFn: typeof fetch,
  nowMs = Date.now(),
): Promise<AccessResult> {
  const team = normalizeTeamDomain(cfg.teamDomain);
  if (!team || !cfg.aud.trim()) return { ok: false, reason: 'Access is not configured (ACCESS_TEAM_DOMAIN, ACCESS_AUD)' };
  if (cfg.requireAllowed && !cfg.allowed.length) return { ok: false, reason: 'ADMIN_EMAILS is empty' };
  if (!token) return { ok: false, reason: 'no Access token' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed token' };
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = b64urlJson(parts[0]!);
    payload = b64urlJson(parts[1]!);
  } catch {
    return { ok: false, reason: 'malformed token' };
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return { ok: false, reason: 'unexpected token type' };

  let key: CryptoKey | undefined;
  try {
    key = await keyFor(team, header.kid, fetchFn, nowMs);
  } catch {
    return { ok: false, reason: 'could not load Access keys' };
  }
  if (!key) return { ok: false, reason: 'unknown signing key' };
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    b64urlBytes(parts[2]!),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) return { ok: false, reason: 'bad signature' };

  const now = nowMs / 1000;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(cfg.aud.trim())) return { ok: false, reason: 'token is for another application' };
  if (payload.iss !== `https://${team}`) return { ok: false, reason: 'token from another team' };
  if (typeof payload.exp !== 'number' || payload.exp + LEEWAY_S < now) return { ok: false, reason: 'token expired' };
  if (typeof payload.nbf === 'number' && payload.nbf - LEEWAY_S > now) return { ok: false, reason: 'token not valid yet' };

  const email = typeof payload.email === 'string' ? payload.email : '';
  const identity = email || (typeof payload.common_name === 'string' ? payload.common_name : '') || String(payload.sub ?? '');
  if (!identity) return { ok: false, reason: 'token has no identity' };
  if (!emailAllowed(cfg.allowed, email)) return { ok: false, reason: 'not in ADMIN_EMAILS' };
  return { ok: true, identity };
}
