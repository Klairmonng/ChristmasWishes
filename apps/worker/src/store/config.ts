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
    setupProblems: setupProblems(env),
    bounceWebhook: (env.BREVO_WEBHOOK_SECRET ?? '').trim().length >= 16,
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

const FILL_IN = 'Fill it in under "production" in apps/worker/wrangler.jsonc and deploy again.';
/** Cloudflare's public Turnstile test keys start like this; they let every bot through. */
const TEST_SITEKEY = /^[123]x0{20}/;

/**
 * Live-site settings that are still placeholders or missing, for the top of /admin.
 * Names only: values (some are secrets) are never shown.
 */
export function setupProblems(env: Env): string[] {
  if (env.ENVIRONMENT === 'local') return [];
  const out: string[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (typeof value === 'string' && value.includes('PASTE-')) out.push(`${name} is not filled in yet (it still says PASTE-...). ${FILL_IN}`);
  }
  const sitekey = (env.TURNSTILE_SITEKEY ?? '').trim();
  if (!sitekey) out.push(`TURNSTILE_SITEKEY is empty: the security check on the offer form cannot load. ${FILL_IN}`);
  else if (TEST_SITEKEY.test(sitekey)) out.push(`TURNSTILE_SITEKEY is a Cloudflare test key: the security check stops nobody. ${FILL_IN}`);
  if (!(env.TURNSTILE_SECRET ?? '').trim()) {
    out.push('TURNSTILE_SECRET is not set: every offer fails the security check. Run "npx wrangler secret put TURNSTILE_SECRET --env production" in apps/worker.');
  }
  return out.sort();
}

/** The one store object that holds all data. */
export function storeStub(env: Env) {
  if (!env.STORE) throw new Error('STORE binding missing');
  const ns = env.STORE_JURISDICTION ? env.STORE.jurisdiction(env.STORE_JURISDICTION as DurableObjectJurisdiction) : env.STORE;
  return ns.get(ns.idFromName('main'));
}
