# ADR-001: Cloudflare Worker → Apps Script → Google Sheets, with a shared core

**Status:** Accepted
**Date:** 2026-11-25
**Feature:** christmas-wishes
**Author:** 10x-Team (Architect + Staff Engineer)

## Context
25 children, one donor each, links shared on social media. Organizers want a spreadsheet as the admin panel.
Budget: free tier. Must enforce "one donor per child" under concurrent claims, support 3 languages, and stay
expandable (more children, regions, handoff modes, channels). Campaign lasts 1–2 months.

## Decision
- A **Cloudflare Worker** is the only public entry point: it serves the static site and `/api/*`, verifies Turnstile,
  rate-limits, validates input, caches the children list for 30 s, and calls the backend with an HMAC-signed RPC.
- A **Google Apps Script web app** is the backend. It runs all business rules inside `LockService` and reads/writes a
  private **Google Sheet** (tabs: Children, Claims, Settings, Log). A time-driven trigger runs a job every 5 min
  (notifications, expiry, reminders, deletion, digests).
- All rules live in a platform-free TypeScript **`core`** module behind interfaces (`Repo`, `Lock`, `Clock`, `Mailer`,
  `Sms`, `Ids`). Apps Script bundles `core` with Google adapters.
- RPC envelope: `{data, sig}` where `data` = JSON `{op, payload, ts, nonce}` and `sig` = HMAC-SHA256 hex. Body-signed
  because Apps Script can't read request headers. ±300 s clock skew, nonce replay cache.
- **Brevo** for email (and SMS if it serves Bulgaria acceptably; else a Bulgarian SMS gateway behind the `Sms` interface).

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Forms (MS/Google) + Sheets | No code | No lock, can't hide taken children | Fails the core rule |
| Browser → Apps Script directly | One less hop | CORS quirks, no Turnstile/rate limit at edge, slow list loads, exposes backend URL | Weaker security and UX |
| Worker + D1 as source of truth, Sheet synced | Fast, real DB constraints | Two-way sync is the hardest part; overkill for 25 children and 1–2 months | Complexity without benefit now |
| Rules in the Worker, Apps Script as thin storage | Logic in one runtime | Availability check and write can't be atomic across Worker invocations | Breaks the lock guarantee |

## Consequences
### Positive
- €0 hosting; organizers use a familiar Sheet; lock guarantees one donor per child.
- Same Worker runs against local, staging or production backends (config only).
- Storage/channel swaps are adapter work.
### Negative
- Apps Script latency (1–3 s per call) and Google quotas.
- Two runtimes to deploy (Wrangler + clasp).
### Risks
- Apps Script answers POSTs through a 302 redirect; Worker fetch must follow it correctly — verified in the first
  Apps Script task.
- Organizers break the Sheet structure — dropdowns, warning-only protection, backups, setup script can rebuild.

## Dependencies
- Google account (Sheet + Apps Script), Cloudflare account, Brevo account (user-owned).
- Constrains: ADR-002 (local backend implements the same RPC contract).
