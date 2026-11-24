# DBA — christmas-wishes

**Updated:** 2026-11-25

## Storage
| Environment | Store | Notes |
|---|---|---|
| Local | `apps/local-backend/.local/data.json` (git-ignored) | Whole dataset in memory, atomic write (temp + rename) on every change; outbox capped at 500, log at 2000 |
| Staging/Production | Google Sheet tabs Children, Claims, Settings, Log (+ Script Properties for meta) | Adapter in T13 |

## Schema
As spec §6. Code types: `packages/core/src/types.ts` (`Child`, `Claim`, `Settings`, `LogEntry`).
Meta key/values (`lastDigestAt`, `dataDeletedAt`, local-only `clockOffsetMs`, `failEmail`, `failSms`).

## Integrity rules (enforced in core, inside the lock)
- One active claim per child (`reserved|confirmed|shipped|collected|delivered`).
- Donor limit by normalized phone OR email over active claims (delivered counts).
- `idempotencyKey` makes claim retries return the original claim.
- Tokens: 64 hex chars (two random UUIDs).

## Notes for the Sheet adapter (T13)
- Map columns by header name, not position; validate headers in the setup script.
- Batch `getValues` / `setValues`; one `getValues` per tab per request.
- Phone column formatted as plain text; all donor text through `sheetSafe()` (formula injection).
- Data validation dropdowns for `status`, `category`, `handoff_mode`; warning-only protection on script columns.
- At 25 children / ≤ 100 claims, full-tab reads are well within Apps Script limits.

## Retention
Cancelled/expired claims anonymized after notification; all claims anonymized on `dataDeletionDate`
(`anonymizePatch` in `packages/core/src/notify.ts`).
