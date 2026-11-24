import type { RateLimiter, Runtime, SimpleCache } from './env';

const CACHE_ORIGIN = 'https://cache.christmas-wishes.internal/';

/** Cloudflare Cache API (per data centre). */
export function edgeCache(): SimpleCache {
  const cache = (caches as unknown as { default: Cache }).default;
  const req = (key: string) => new Request(CACHE_ORIGIN + encodeURIComponent(key));
  return {
    async get(key) {
      const hit = await cache.match(req(key));
      return hit ? hit.text() : null;
    },
    async put(key, value, ttl) {
      await cache.put(req(key), new Response(value, { headers: { 'Cache-Control': `max-age=${ttl}` } }));
    },
    async delete(key) {
      await cache.delete(req(key));
    },
  };
}

/** Sliding-window limiter per isolate. Turnstile is the main bot defence; this caps bursts. */
export function memoryLimiter(): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    allow(key, limit, windowMs) {
      const now = Date.now();
      const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (list.length >= limit) {
        hits.set(key, list);
        return false;
      }
      list.push(now);
      hits.set(key, list);
      if (hits.size > 10_000) hits.clear();
      return true;
    },
  };
}

let shared: Runtime | undefined;
export function defaultRuntime(): Runtime {
  shared ??= { fetch: (...a) => fetch(...a), cache: edgeCache(), limiter: memoryLimiter() };
  return shared;
}
