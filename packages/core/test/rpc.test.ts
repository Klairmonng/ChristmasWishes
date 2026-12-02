import { createHmac, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { handleRpc, type RpcSecurity } from '../src';
import { input, makeDeps } from './helpers';

const SECRET = 'test-secret';
const hmacHex = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');

function security(): RpcSecurity {
  const seen = new Set<string>();
  return {
    secret: SECRET,
    hmacHex,
    rememberNonce: (n) => (seen.has(n) ? false : (seen.add(n), true)),
    realNow: () => Date.now(),
  };
}

function envelope(op: string, payload: object, opts: { ts?: number; nonce?: string; secret?: string } = {}) {
  const data = JSON.stringify({ op, payload, ts: opts.ts ?? Date.now(), nonce: opts.nonce ?? randomUUID() });
  return JSON.stringify({ data, sig: hmacHex(opts.secret ?? SECRET, data) });
}

describe('handleRpc', () => {
  it('dispatches a signed request', () => {
    const t = makeDeps();
    const r = handleRpc(envelope('listChildren', {}), t.deps, security());
    expect(r.ok).toBe(true);
  });

  it('rejects bad signatures, stale and replayed requests', () => {
    const t = makeDeps();
    const sec = security();
    expect(handleRpc('not json', t.deps, sec)).toEqual({ ok: false, error: 'bad_request' });
    expect(handleRpc(envelope('health', {}, { secret: 'wrong' }), t.deps, sec)).toEqual({ ok: false, error: 'bad_signature' });
    expect(handleRpc(envelope('health', {}, { ts: Date.now() - 600_000 }), t.deps, sec)).toEqual({ ok: false, error: 'stale_request' });
    const nonce = randomUUID();
    expect(handleRpc(envelope('health', {}, { nonce }), t.deps, sec).ok).toBe(true);
    expect(handleRpc(envelope('health', {}, { nonce }), t.deps, sec)).toEqual({ ok: false, error: 'replayed_request' });
  });

  it('answers "try again" when the backend lock times out', () => {
    const t = makeDeps();
    t.deps.lock = {
      run: () => {
        const e = new Error('lock timeout');
        e.name = 'LockTimeout';
        throw e;
      },
    };
    expect(handleRpc(envelope('createClaim', input()), t.deps, security())).toEqual({ ok: false, error: 'backend_unavailable' });
  });

  it('validates createClaim authoritatively', () => {
    const t = makeDeps();
    const bad = handleRpc(envelope('createClaim', input({ email: 'x' })), t.deps, security());
    expect(bad.ok).toBe(false);
    const good = handleRpc(envelope('createClaim', input()), t.deps, security());
    expect(good.ok).toBe(true);
  });

  it('handles 10 parallel claims for one child: exactly one wins', async () => {
    const t = makeDeps();
    const sec = security();
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        Promise.resolve().then(() =>
          handleRpc(envelope('createClaim', input({ phone: `0888 000 0${10 + i}`, email: `d${i}@example.com` })), t.deps, sec),
        ),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === 'child_taken')).toHaveLength(9);
  });
});
