# Architect — christmas-wishes

**Date:** 2026-11-25 · **ADRs:** 001, 002, 003 · **Spec:** §5–§9

## Components and boundaries
| Unit | Owns | Interface in | Interface out |
|---|---|---|---|
| `packages/core` | Types, validation, normalization, rules, state machine, job, i18n messages for email/SMS | Function calls with injected ports | Ports: `Repo`, `Lock`, `Clock`, `Mailer`, `Sms`, `Ids` |
| `apps/worker` | HTTP edge: static assets, `/api/*`, Turnstile, rate limit, cache, security headers | Public HTTP (spec §9) | Signed RPC → `BACKEND_URL` |
| `apps/apps-script` | Production backend: `doPost` RPC, `tick` job, Sheet setup | Signed RPC | Google Sheet, Brevo HTTP API |
| `apps/local-backend` | Local backend + admin page | Signed RPC; admin HTTP (localhost only) | JSON file, Outbox files |
| `apps/web` | Pages, i18n, theme, client scripts | Browser | Public `/api/*` only |

## Data flow — claim
1. Browser `POST /api/claims` → Worker validates (core), verifies Turnstile, rate-limits.
2. Worker signs `createClaim` → backend verifies signature/ts/nonce.
3. Backend acquires lock → loads settings, child, donor's active claims → core `createClaim` decides → repo writes →
   lock released → `reserved` email sent (failure tolerated; job retries).
4. Worker returns 201 `{statusToken}` and purges the children-list cache.

## Failure modes
| Failure | Effect | Handling |
|---|---|---|
| Backend unreachable / slow (> 10 s) | Claims fail | 503 to user; health check alerts; no queueing |
| Lock not acquired in 10 s | One claim fails | 503 "try again"; idempotency key makes retry safe |
| Brevo down | Notifications delayed | Job retries; `last_notified_status` prevents duplicates |
| Stale cached list | User picks a just-taken child | 409 `child_taken`, list refetched |
| Sheet structure edited | Reads fail | Header-based column lookup (not positions); setup script validates headers and logs errors |
| Bot flood | Fake claims | Turnstile + honeypot + rate limit + 24 h confirm expiry |

## Trade-offs accepted
- Simplicity over throughput (Apps Script latency) — fine for 25 children.
- Eventual notifications (≤ 5 min) for organizer-driven statuses.
