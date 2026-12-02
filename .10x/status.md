# Status — Christmas Wishes

**Current phase:** 4 — Implementation in progress (M1 local version done; next: T13 Apps Script)
**Feature slug:** `christmas-wishes`
**Spec:** `.10x/specs/2026-11-25-christmas-wishes-design.md` (approved 2026-11-25)
**Last updated:** 2026-11-26

## Key dates
| Milestone | Date |
|---|---|
| Local version ready | ≈ 30 Nov 2026 |
| Staging ready | ≈ 3 Dec 2026 |
| Soft launch | ≈ 5–6 Dec 2026 |
| Full launch (P1 done) | ≈ 9 Dec 2026 |
| Gifts ready for collection | 15 Dec 2026 (Sheet setting) |
| Donor data deletion | 31 Jan 2027 (Sheet setting) |

## Phases
| Phase | Status |
|---|---|
| 0 Brainstorming | Complete (spec approved 2026-11-25) |
| 1 Strategy | Complete (2026-11-25) |
| 2 Design (ADRs) | Complete (2026-11-25) — ADR-001..003 |
| 3 Planning | Complete (2026-11-25) — T1..T20 |
| 4 Implementation | In progress — M1 done 2026-11-25 |
| 5 Verification | Not started |
| 6 Delivery | Not started |

## Blockers
None.

## Notes
- 2026-11-26: the client asked to store children's addresses. This reverses the earlier rule that addresses never enter
  the system. Mitigations: internal column only, never sent to the site, cleared on the deletion date. Guardian consent
  should cover it.
- T13 (Apps Script) must also: fill empty child codes from `child_code_prefix`, add the `Queue` view, read the new
  Settings keys (`email_confirmation`, `organizer_approval`, `field_*`, `child_code_prefix`, `donor_cancellation`,
  `gift_budget_hint_enabled`, `gift_budget_hint_bg/_mk/_en`, `child_addresses`), and add Sheet dropdowns (data
  validation) for `Children.address` from `child_addresses` and for `Children.category`, and create the `Messages`
  tab (email texts) prefilled with the built-in texts via `defaultEmailText`.
- In the live version the Google Sheet is the admin panel. The local admin page is only a stand-in for testing.

## Tasks (details: decisions/engineering-manager/christmas-wishes.md)
- [x] T1 Scaffold monorepo
- [x] T2 core: types, validation, normalization
- [x] T3 core: rules, state machine, job
- [x] T4 core: email/SMS rendering
- [x] T5 local-backend: RPC, repo, Outbox, seed
- [x] T6 local-backend: admin page
- [x] T7 worker API
- [x] T8 web: shell, i18n, theme, content pages
- [x] T9 web: wishes + claim form
- [x] T10 web: confirm + status pages
- [x] T11 dev scripts + phone/tunnel guide
- [x] T12 tests (unit, concurrency, worker, e2e) → M1 local version
- [x] T12b client feedback (2026-11-26): organizer approval queue, email-confirmation setting, field toggles, child address + gift type on add, code prefix with auto-numbering, no per-donor limit by default, donor-cancellation setting (off; FAQ answer hidden while off)
- [ ] T13 apps-script adapters + setup
- [ ] T14 staging deploy → M2
- [ ] T15 link previews + analytics (P1)
- [ ] T16 SMS adapter (P1)
- [ ] T17 backups, digest, monitoring, runbook (P1)
- [ ] T18 verification (QA + security)
- [ ] T19 production → M3 soft launch
- [ ] T20 drop-off + courier modes (P2)
