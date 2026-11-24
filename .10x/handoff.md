# Handoff — Implementation in progress (Phase 4, after M1)

**From:** SDE **To:** SDE (next tasks) / user
**Feature slug:** `christmas-wishes`

## Done (M1 local version)
`npm run local` → site http://localhost:8787, admin http://127.0.0.1:8788/admin. 86 tests green.
Details, deviations and tech debt: `decisions/sde/christmas-wishes.md`; storage notes: `decisions/dba/christmas-wishes.md`.

## Next
- T13 Apps Script adapters (SheetRepo, LockService, Brevo, `doPost`, `tick` trigger, setup script) — start with the
  Worker → Apps Script redirect spike. Can be written now; deploying needs the user's Google account (`clasp login`).
- T14 staging needs: Google, Cloudflare, Brevo accounts (user, due 1 Dec).
- Phase 5 needs a decision: install Playwright browsers (~150 MB) for automated e2e.

## Waiting on the user
Accounts (Google, Cloudflare, Brevo, SMS), domain, children data + consent, privacy controller name/email,
Macedonian review, gift budget hint.
