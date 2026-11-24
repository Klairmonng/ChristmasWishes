# ADR-002: Local version via a Node backend that speaks the Apps Script RPC contract

**Status:** Accepted
**Date:** 2026-11-25
**Feature:** christmas-wishes
**Author:** 10x-Team (Architect + Staff Engineer)

## Context
The user wants a local version to test everything before going live. Google, Cloudflare and Brevo accounts don't
exist yet. The dev machine has Node 24 and cloudflared but no Docker.

## Decision
- `apps/local-backend`: a small Node HTTP server implementing the same signed RPC ops as Apps Script, built on the
  same `core`, with local adapters:
  - `Repo` → JSON file (`.local/data.json`, atomic write via temp file + rename), seeded with 25 fictional children.
  - `Lock` → in-process async mutex (single process = same serialization guarantee as `LockService`).
  - `Mailer`/`Sms` → Outbox files (`.local/outbox/`), viewable in the admin page.
  - `Clock` → system time + adjustable offset (admin "skip ahead").
  - Job runs every 30 s plus a "run now" button.
- A local-only admin page (served by the local backend, never deployed) stands in for the Sheet.
- The Worker runs under `wrangler dev` (local workerd) with Turnstile test keys and `BACKEND_URL` pointing at the
  local backend.

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Use a real test Google Sheet only | Highest fidelity | Needs accounts now; not offline | Blocks testing until accounts exist (still supported later by pointing `BACKEND_URL` at staging) |
| Backend inside wrangler dev (Durable Object/D1 local) | One process | Different storage semantics from prod; admin UI harder | Node adapter mirrors Apps Script more simply |
| Mailpit for email | Real SMTP view | Needs Docker or extra binary; prod uses an HTTP API, not SMTP | Outbox shows the exact rendered output with zero installs |

## Consequences
### Positive
- Full flow testable today with no accounts; deterministic tests via fake clock.
- Same `core` code in local and production, so local tests cover the real rules.
### Negative
- Sheet-specific adapter code (SheetRepo, LockService) is only exercised on staging.
### Risks
- Drift between local and Apps Script adapters — mitigated by a shared adapter contract test suite run against both
  (Apps Script via staging).

## Dependencies
- ADR-001 RPC contract. Node ≥ 20.
