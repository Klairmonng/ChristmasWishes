# Handoff — Strategy → Design (Phase 1 → 2)

**From:** CTO + Product Manager **To:** Principal Architect + Staff Engineer
**Feature slug:** `christmas-wishes`
**Spec (source of truth):** `.10x/specs/2026-11-25-christmas-wishes-design.md`

## Settled
- Build verdict and stack: `decisions/cto/christmas-wishes.md`.
- Requirements, priority tiers (P0/P1/P2, nothing cut) and user-owned inputs: `decisions/product-manager/christmas-wishes.md`.
- Soft launch ≈ 5–6 Dec; deadline 15 Dec; spec §21 assumptions accepted.

## Architect + Staff Engineer to do
- ADRs: overall architecture (Worker → Apps Script → Sheets, shared `core` + adapters, signed RPC); local version design;
  front-end stack and Cloudflare hosting form.
- Component boundaries, failure modes, repo layout, coding standards.

## Open research carried forward
- SMS provider for Bulgaria (Brevo vs local gateway).
- Worker → Apps Script redirect handling (spike in the first Apps Script task).

## Dev machine
Node v24.21.0, npm 10.5.2, git 2.40.0, cloudflared 2024.10.0. No Docker.
