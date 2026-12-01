import { err, ok, type Result } from './errors';
import type { Deps } from './ports';
import { cancelClaim, confirmClaim, createClaim, getStatus, listChildren, setTracking } from './rules';
import { validateClaimInput, validateTracking } from './validate';

export const RPC_OPS = [
  'listChildren',
  'createClaim',
  'confirmClaim',
  'getStatus',
  'cancelClaim',
  'setTracking',
  'health',
] as const;
export type RpcOp = (typeof RPC_OPS)[number];

/** Max difference between the Worker's and the backend's clocks. */
export const RPC_MAX_SKEW_MS = 300_000;

export interface RpcRequestData {
  op: RpcOp;
  payload: Record<string, unknown>;
  ts: number;
  nonce: string;
}

export interface RpcSecurity {
  secret: string;
  hmacHex(secret: string, data: string): string;
  /** Returns false if the nonce was already seen recently. */
  rememberNonce(nonce: string): boolean;
  /** Real wall-clock time (not the simulated clock). */
  realNow(): number;
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Verifies the signed envelope `{data, sig}` and dispatches the operation. Never throws. */
export function handleRpc(bodyText: string, deps: Deps, sec: RpcSecurity): Result<unknown> {
  let data: string;
  let sig: string;
  try {
    const envelope = JSON.parse(bodyText) as { data?: unknown; sig?: unknown };
    if (typeof envelope.data !== 'string' || typeof envelope.sig !== 'string') return err('bad_request');
    data = envelope.data;
    sig = envelope.sig;
  } catch {
    return err('bad_request');
  }
  if (!sec.secret || !timingSafeEqual(sec.hmacHex(sec.secret, data), sig.toLowerCase())) return err('bad_signature');

  let req: RpcRequestData;
  try {
    req = JSON.parse(data) as RpcRequestData;
  } catch {
    return err('bad_request');
  }
  if (typeof req.ts !== 'number' || Math.abs(sec.realNow() - req.ts) > RPC_MAX_SKEW_MS) return err('stale_request');
  if (typeof req.nonce !== 'string' || req.nonce.length < 16 || !sec.rememberNonce(req.nonce)) {
    return err('replayed_request');
  }
  const payload = req.payload && typeof req.payload === 'object' ? req.payload : {};
  return dispatchRpc(req.op, payload, deps, sec.realNow);
}

/**
 * Runs one operation. Used by `handleRpc` after the signature check, and directly by backends that are
 * called without the signed envelope (the Cloudflare Durable Object). Never throws.
 */
export function dispatchRpc(
  op: unknown,
  payload: Record<string, unknown>,
  deps: Deps,
  realNow: () => number = () => Date.now(),
): Result<unknown> {
  try {
    switch (op as RpcOp) {
      case 'listChildren':
        return ok(listChildren(deps));
      case 'createClaim': {
        const input = validateClaimInput(payload, deps.repo.getSettings());
        return input.ok ? createClaim(deps, input.value) : input;
      }
      case 'confirmClaim':
        return confirmClaim(deps, payload.confirmToken);
      case 'getStatus':
        return getStatus(deps, payload.statusToken);
      case 'cancelClaim':
        return cancelClaim(deps, payload.statusToken);
      case 'setTracking': {
        const input = validateTracking(payload);
        return input.ok ? setTracking(deps, payload.statusToken, input.value) : input;
      }
      case 'health':
        return ok({ ok: true });
      default:
        return err('bad_request');
    }
  } catch (e) {
    // Another request held the lock too long: the Worker answers "try again in a minute".
    if (e instanceof Error && e.name === 'LockTimeout') return err('backend_unavailable');
    try {
      deps.repo.log({
        at: new Date(realNow()).toISOString(),
        level: 'error',
        event: 'rpc_failed',
        detail: `${String(op)}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200),
      });
    } catch {
      /* ignore */
    }
    return err('internal');
  }
}
