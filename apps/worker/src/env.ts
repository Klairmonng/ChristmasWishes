export interface Env {
  ASSETS: Fetcher;
  /** local | staging | production */
  ENVIRONMENT: string;
  /** Apps Script web-app URL (production/staging) or the local backend's /rpc. */
  BACKEND_URL: string;
  BACKEND_SECRET: string;
  TURNSTILE_SITEKEY: string;
  TURNSTILE_SECRET: string;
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
