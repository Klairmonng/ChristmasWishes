# Handoff — Brainstorming → Strategy (Phase 0 → 1)

**From:** Orchestrator (brainstorming) **To:** CTO + Product Manager (Phase 1), after the user approves the spec
**Feature slug:** `christmas-wishes`
**Spec (source of truth):** `.10x/specs/2026-11-25-christmas-wishes-design.md`

## What we're building
A website where people pick a child's Christmas wish (toy) and commit to gifting it. Exactly one donor per child.
Donor data (name, phone, email, address) is stored in Google Sheets, which organizers use as the admin panel.
Donors follow their donation's status on the site and get email (+ optional SMS) updates.

## Decisions from the user
| Topic | Decision |
|---|---|
| Matching | Donor picks a child from a public list; claiming locks the child for everyone |
| Form | Built into the site (Microsoft/Google Forms rejected: can't enforce one donor per child) |
| Architecture | Approach A: Cloudflare (static site + Worker API) → Google Apps Script → Google Sheets; Brevo for email/SMS |
| Local version | Required: run the whole system locally to test it out (requested 2026-11-24) |
| Campaign length | 1–2 months at most "for now" (may be rerun next season). Stay on Cloudflare, free plan only; no paid plan or D1 migration planned (2026-11-25) |
| Dates | Launch ≈ 9 Dec 2026; gifts ready for collection ≈ 15 Dec 2026 (2026-11-25) |
| Scale | 25 children now, Blagoevgrad region only; must be expandable (more children, regions, features) |
| Logistics | Organizers collect gifts from donors and deliver them manually. Keep drop-off + courier (Speedy/Econt tracking) as switchable modes |
| Theme | Cozy handmade: kraft #F3EADB, warm red #C0392B, sage #6B8F71, honey #E8C07D, ink brown #3A2E25; gift tags, letters to Santa, twine, stamps |
| Languages | Bulgarian (default), Macedonian, English |
| Public child info | First name + age + wish only |
| Organizer | Informal community group (no legal entity) |
| Law | Bulgaria → GDPR + Bulgarian Personal Data Protection Act |
| Notifications | Email on status changes; SMS optional and automated (on confirmation and when the child receives the gift); donation status visible on the site |
| Donor limit | 1 child per donor, configurable |
| Domain | Buy a custom domain |
| Features | Keep all brainstormed features ("That does not mean to remove some of the features. It can be expanded later on") |

## Awaiting user decision at spec review
- Launch ≈ 9 Dec leaves ~6 days before the 15 Dec deadline: soft-launch ≈ 5–6 Dec, or move the deadline to ≈ 18 Dec (spec §19).
- Assumptions in spec §21: SMS opt-in; only unconfirmed reservations auto-expire; BG at `/`; donors 18+.

## Open research (resolve in Phase 2/3)
- SMS provider for Bulgaria (Brevo vs local gateway): price, sender-ID rules.
- Worker → Apps Script redirect handling (verify in first implementation task).
- Courier tracking APIs (Speedy needs a client account; Econt unconfirmed; aggregator alternative) — only when courier mode is enabled.
- Domain/TLD and registrar.

## Dev machine tooling (checked 2026-11-24)
Node v24.21.0, npm 10.5.2, git 2.40.0, cloudflared 2024.10.0. No Docker → the local version must not depend on Docker.

## Next step
User reviews the spec → Phase 1: write `decisions/cto/christmas-wishes.md` and `decisions/product-manager/christmas-wishes.md`.
