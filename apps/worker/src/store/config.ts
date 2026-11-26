import type { Env } from '../env';
import type { StoreConfig } from './core';
import { listFromVar } from './senders';

export const usesStore = (env: Env) => env.BACKEND === 'do';

export function storeConfig(env: Env): StoreConfig {
  const local = env.ENVIRONMENT === 'local';
  return {
    environment: env.ENVIRONMENT,
    siteUrl: (env.SITE_URL ?? '').trim().replace(/\/+$/, ''),
    localTools: local,
    send: {
      emailProvider: (env.EMAIL_PROVIDER ?? (local ? 'log' : '')).trim().toLowerCase(),
      brevoApiKey: (env.BREVO_API_KEY ?? '').trim(),
      emailFrom: (env.EMAIL_FROM ?? '').trim(),
      emailFromName: (env.EMAIL_FROM_NAME ?? '').trim() || 'Christmas Wishes',
      emailReplyTo: (env.EMAIL_REPLY_TO ?? '').trim(),
      emailAllowlist: listFromVar(env.EMAIL_ALLOWLIST),
      smsProvider: (env.SMS_PROVIDER ?? (local ? 'log' : '')).trim().toLowerCase(),
      smsSender: (env.SMS_SENDER ?? '').trim(),
    },
  };
}

/** The one store object that holds all data. */
export function storeStub(env: Env) {
  if (!env.STORE) throw new Error('STORE binding missing');
  const ns = env.STORE_JURISDICTION ? env.STORE.jurisdiction(env.STORE_JURISDICTION as DurableObjectJurisdiction) : env.STORE;
  return ns.get(ns.idFromName('main'));
}
