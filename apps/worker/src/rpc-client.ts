import type { Result, RpcOp } from '@cw/core';
import type { Env, Runtime } from './env';

const TIMEOUT_MS = 10_000;

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Calls the backend with a body-signed envelope. Apps Script answers POSTs with a 302 to a
 * googleusercontent.com URL that must be fetched with GET; fetch's default redirect handling does that.
 */
export async function callBackend<T>(env: Env, rt: Runtime, op: RpcOp, payload: Record<string, unknown>): Promise<Result<T>> {
  const data = JSON.stringify({ op, payload, ts: Date.now(), nonce: crypto.randomUUID() });
  const body = JSON.stringify({ data, sig: await hmacHex(env.BACKEND_SECRET, data) });
  let res: Response;
  try {
    res = await rt.fetch(env.BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: 'backend_unavailable' };
  }
  if (!res.ok) return { ok: false, error: 'backend_unavailable' };
  try {
    const json = (await res.json()) as Result<T>;
    if (json && typeof json === 'object' && 'ok' in json) return json;
  } catch {
    /* fall through */
  }
  return { ok: false, error: 'backend_unavailable' };
}
