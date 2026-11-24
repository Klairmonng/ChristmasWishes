# Staff Engineer — christmas-wishes

**Date:** 2026-11-25

## Repo layout
```
package.json            npm workspaces + top-level scripts (dev, local, test, e2e, build)
packages/core/          domain (no platform imports)
  src/types.ts  errors.ts  settings.ts  validate.ts  normalize.ts  rules.ts  job.ts  ports.ts
  src/messages/{bg,mk,en}.ts  render.ts       email HTML + SMS text
apps/web/               Astro site (src/pages, src/i18n/{bg,mk,en}.json, src/styles/tokens.css, public/fonts)
apps/worker/            Worker (src/index.ts, routes/, turnstile.ts, rpc.ts, headers.ts), wrangler.jsonc
apps/local-backend/     Node server (server.ts, repo-file.ts, mutex.ts, outbox.ts, admin/), seed.json
apps/apps-script/       adapters (sheet-repo.ts, lock.ts, brevo.ts), entry.ts, setup.ts, esbuild → dist/Code.js, .clasp.json
tests/e2e/              Playwright specs
```

## Cross-cutting concerns
| Concern | Standard |
|---|---|
| Validation | `core/validate.ts` used by Worker (fast) and backend (authoritative) |
| Phone | `libphonenumber-js` (min metadata), default region BG, E.164 |
| IDs/tokens | `Ids` port: Worker/Node use `crypto.randomUUID`, Apps Script `Utilities.getUuid`; tokens = two UUIDs without dashes |
| Time | `Clock` port; ISO-8601 UTC in storage; display in Europe/Sofia |
| Signing | HMAC-SHA256 hex; Worker via WebCrypto, Node via `node:crypto`, Apps Script via `Utilities.computeHmacSha256Signature` |
| Sheet access | Columns by header name; batch `getValues`/`setValues`; text format + `'` guard for user input |
| i18n | Site: JSON dictionaries + build-time key check. Email/SMS: `core/messages/*` with the same key check |
| Config | Runtime settings from the Settings tab/JSON; deploy config via `wrangler.jsonc` vars + secrets |
| Security headers | Set in Worker for all responses (spec §13) |

## Reuse
Greenfield. Shared `core` is the main reuse point across Worker, Apps Script and local backend.

## Apps Script build notes
- Bundle `core` + adapters with esbuild (`format: iife`, target ES2020), assign `doPost`, `tick`, `setup` to `globalThis`.
- Deploy with clasp (user runs `clasp login` once).
