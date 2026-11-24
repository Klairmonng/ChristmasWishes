import { createHmac, randomUUID } from 'node:crypto';
import type { Deps, RpcSecurity } from '@cw/core';
import type { FileStore } from './store';

export function localDeps(store: FileStore, siteUrl: string): Deps {
  const now = () => new Date(Date.now() + store.clockOffsetMs);
  return {
    repo: store.repo,
    // Node runs each request to completion on one thread, so the synchronous core is already serialized.
    lock: { run: (fn) => fn() },
    clock: { now },
    mailer: {
      send(m) {
        if (store.flag('failEmail')) throw new Error('simulated email failure');
        store.addOutbox({ channel: 'email', to: m.to, kind: m.kind, subject: m.subject, text: m.text, html: m.html }, now());
      },
    },
    sms: {
      send(m) {
        if (store.flag('failSms')) throw new Error('simulated SMS failure');
        store.addOutbox({ channel: 'sms', to: m.to, kind: m.kind, text: m.text }, now());
      },
    },
    ids: { uuid: () => randomUUID() },
    siteUrl,
  };
}

export function localSecurity(secret: string): RpcSecurity {
  const seen = new Map<string, number>();
  return {
    secret,
    hmacHex: (key, data) => createHmac('sha256', key).update(data).digest('hex'),
    rememberNonce(nonce) {
      const t = Date.now();
      for (const [n, exp] of seen) if (exp < t) seen.delete(n);
      if (seen.has(nonce)) return false;
      seen.set(nonce, t + 600_000);
      return true;
    },
    realNow: () => Date.now(),
  };
}
