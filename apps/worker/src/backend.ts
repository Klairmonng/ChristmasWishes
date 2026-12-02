import type { Result, RpcOp } from '@cw/core';
import type { Env, Runtime } from './env';
import { callBackend as callSigned } from './rpc-client';
import { storeStub, usesStore } from './store/config';

/** Calls the configured backend: the Durable Object (BACKEND=do) or the signed RPC (Apps Script, local backend). */
export async function callBackend<T>(env: Env, rt: Runtime, op: RpcOp, payload: Record<string, unknown>): Promise<Result<T>> {
  if (!usesStore(env)) return callSigned<T>(env, rt, op, payload);
  try {
    return (await storeStub(env).call(op, payload)) as Result<T>;
  } catch {
    return { ok: false, error: 'backend_unavailable' };
  }
}
