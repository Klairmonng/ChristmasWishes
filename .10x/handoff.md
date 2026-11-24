# Handoff — Design → Planning (Phase 2 → 3)

**From:** Principal Architect + Staff Engineer **To:** Engineering Manager + Senior Engineer
**Feature slug:** `christmas-wishes`
**Spec:** `.10x/specs/2026-11-25-christmas-wishes-design.md`

## Settled
- ADR-001 Worker → Apps Script → Sheets with shared `core` + adapters and HMAC-signed RPC.
- ADR-002 Local backend (Node) speaking the same RPC; Outbox; local admin page; fake clock.
- ADR-003 Astro static site served by one Worker with static assets.
- Components, data flow, failure modes: `decisions/architect/christmas-wishes.md`.
- Repo layout and standards: `decisions/staff-engineer/christmas-wishes.md`.

## EM + Senior Engineer to do
- Tasks ≤ half a day, sequenced so the local version is usable first (≈ 30 Nov), then staging (≈ 3 Dec),
  soft launch ≈ 5–6 Dec. Priority tiers in `decisions/product-manager/christmas-wishes.md`.
- Flag user-owned steps (accounts, domain, data) with due dates.

## Open research
- SMS provider for Bulgaria; Worker → Apps Script redirect (first Apps Script task).
