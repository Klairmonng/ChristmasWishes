import type { WishesStore } from './store/durable-object';

export interface Env {
  ASSETS: Fetcher;
  /** local | staging | production */
  ENVIRONMENT: string;
  /** `do`: data in the Cloudflare Durable Object. Anything else: the signed RPC to BACKEND_URL. */
  BACKEND?: string;
  /** Apps Script web-app URL (production/staging) or the local backend's /rpc. */
  BACKEND_URL: string;
  BACKEND_SECRET: string;
  TURNSTILE_SITEKEY: string;
  TURNSTILE_SECRET: string;

  // Durable Object backend only.
  STORE?: DurableObjectNamespace<WishesStore>;
  /** `eu` keeps the data in the EU. Decide before the first offer: changing it starts an empty store. */
  STORE_JURISDICTION?: string;
  SITE_URL?: string;
  /** Cloudflare Access: team domain (myteam.cloudflareaccess.com) and the admin application's AUD tag. */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Optional extra check: only these emails or @domains may use /admin, even if Access lets others in. */
  ADMIN_EMAILS?: string;
  EMAIL_PROVIDER?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  EMAIL_REPLY_TO?: string;
  EMAIL_ALLOWLIST?: string;
  /** Secret in Brevo's webhook URL; turns on /api/brevo-events (bounces shown on /admin). At least 16 characters. */
  BREVO_WEBHOOK_SECRET?: string;
  SMS_PROVIDER?: string;
  SMS_SENDER?: string;
}

/** Things the API needs from the platform; swapped for fakes in tests. */
export interface Runtime {
  fetch: typeof fetch;
  cache: SimpleCache;
  limiter: RateLimiter;
}

export interface SimpleCache {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface RateLimiter {
  /** true if the request is allowed. */
  allow(key: string, limit: number, windowMs: number): boolean;
}
