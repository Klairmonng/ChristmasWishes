# Senior Engineer — christmas-wishes

**Date:** 2026-11-25 · Implementation approach per task (task list: `engineering-manager/christmas-wishes.md`)

| Task | Approach | Tricky parts |
|---|---|---|
| T1 | npm workspaces; root `tsconfig.base.json` (strict, ES2022, bundler resolution); Vitest at root with projects | Keep `core` free of Node/DOM types (`lib: ["ES2022"]`) |
| T2 | Pure functions; `validateClaimInput(input, settings) → {ok, value} \| {ok:false, fields}`; `libphonenumber-js/min` | Name regex must accept Cyrillic incl. Macedonian letters (`\p{L}` with `u` flag) |
| T3 | `createClaim(ctx, input)` where `ctx` = ports; all reads + writes inside `lock.run()`. State machine as a transition table. Job = idempotent steps, each wrapped so one failure doesn't stop others | Idempotency key lookup before limits; donor match on phone OR email over active statuses only; organizer overrides fill timestamps |
| T4 | Message catalog per language (typed keys); `renderEmail(kind, lang, data) → {subject, html, text}`; inline-styled HTML; SMS ≤ 70 chars checked in tests | Escape all interpolated values; MK catalog drafted, flagged for native review |
| T5 | `node:http` server; JSON repo with write-to-temp + rename; promise-chain mutex; HMAC verify identical to Apps Script; tick every 30 s | Clock offset applied via `Clock` port only |
| T6 | Server-rendered HTML admin at `/admin` on localhost; forms POST to admin routes | Bind to localhost only; never bundled into the Worker |
| T7 | Router by path; WebCrypto HMAC; Turnstile siteverify (test keys locally); Cache API for children list (30 s) + purge after claim; Workers rate-limit binding (fallback: in-memory per-isolate limiter) | Follow Apps Script 302 with GET; 10 s timeout via `AbortSignal.timeout` |
| T8 | Astro i18n (`defaultLocale: 'bg'`, `prefixDefaultLocale: false`); tokens in `tokens.css`; self-hosted WOFF2 subsets | Verify Cyrillic glyph coverage for MK letters before choosing fonts |
| T9 | Fetch `/api/children` once; filter client-side; claim page reads `?child=`; Turnstile widget explicit render; idempotency key = `crypto.randomUUID()` kept for retries | No `innerHTML` with data; textContent only |
| T10 | Read token from `location.hash`; POST to API; render timeline; cancel needs a confirm dialog | `Referrer-Policy: no-referrer` on these pages |
| T11 | `concurrently` runs astro dev, wrangler dev, local-backend; `local` = astro build + wrangler dev + local-backend | Windows-friendly scripts (no bash-only syntax) |
| T12 | Concurrency: 10 parallel `createClaim` → exactly 1 success; Playwright projects: Pixel 7, iPhone 14 | Run e2e against `npm run local` |
| T13 | SheetRepo maps headers → columns; batch reads; `LockService.getScriptLock().waitLock(10000)`; `UrlFetchApp` to Brevo; nonce cache in `CacheService`; setup script builds tabs, validation, protection | 6-min execution limit irrelevant at this scale; text format on phone column |
| T14 | `clasp push` + new deployment version; Worker preview env with `BACKEND_URL` + secrets | Brevo sender domain needs DNS records |

## Review checklist (every task)
Tests pass · no donor data in logs · strings via i18n · inputs validated at the boundary · no secrets committed.
