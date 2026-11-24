# SDE — christmas-wishes

**Updated:** 2026-11-25 · **Milestone M1 (local version): done** — tasks T1–T12

## Built
| Task | Result | Commit |
|---|---|---|
| T1 | npm workspaces monorepo, TS strict, Vitest, .gitignore/.gitattributes | 2fcd5bd |
| T2–T4 | `packages/core`: validation/normalization, rules, state machine, job, notify, BG/MK/EN email + SMS, signed RPC, memory repo | 2fcd5bd |
| T5–T6 | `apps/local-backend`: signed RPC, JSON-file store, Outbox, 25 fictional children, admin page (statuses, settings, children, clock skip, failure simulation, reset) | 673d2f2 |
| T7 | `apps/worker`: `/api/*`, validation, Turnstile, rate limit, 30 s children cache, signed backend calls, 404 fallback | 673d2f2 |
| T8–T10 | `apps/web`: Astro site BG `/`, `/mk/`, `/en/` — home, wishes, claim, confirm, status, FAQ, privacy, 404; CSP via `_headers` | bd4638e |
| T11 | `npm run local` / `npm run dev`; README with phone + tunnel guide | bd4638e |
| T12 | 86 tests (core 72, local backend 4, worker 8, i18n 2) + manual browser run | bd4638e |

Verified manually in the browser: claim with field errors → success → confirm → status (BG and MK), Outbox shows
reserved + confirmed emails, confirmed SMS and organizer alert; mobile 375 px has no horizontal scroll; CSP and
security headers served; no inline scripts in the build.

## Deviations from plan
- **Core is synchronous.** Apps Script `doPost` can't await Promises, so all ports (`Repo`, `Mailer`, …) are sync.
  Node local backend is single-threaded, so its `Lock` is a no-op.
- **Worker tests run in plain Node** against the real local backend with a fake cache/limiter, instead of
  `@cloudflare/vitest-pool-workers` (simpler, same coverage of our code).
- **Rate limiting is per-isolate in memory** (no Workers rate-limit binding). Turnstile remains the main defence.
- **Confirm page** shows a generic prompt + button; the child summary appears after confirming (the confirm token
  isn't accepted by the status endpoint by design).
- **Playwright e2e not set up yet** — needs a ~150 MB browser download; deferred to Phase 5 (ask user). M1 was
  verified manually in the browser pane instead.
- Fonts chosen: Caveat (display) + Nunito (body); Macedonian letters render (checked ќ).

## Tech debt / follow-ups
- Speedy/Econt public tracking URLs in `apps/web/src/scripts/status.ts` are unverified (courier mode is off).
- Macedonian texts (site + emails) need native-speaker review.
- `hreflang` links are relative; switch to absolute once the domain is known. OG images per language: T15.
- Remaining Phase 4 tasks: T13 Apps Script adapters, T14 staging, T15 previews/analytics, T16 SMS provider,
  T17 backups/digest/monitoring, T20 drop-off/courier polish.
