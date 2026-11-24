# Status — Christmas Wishes

**Current phase:** 3 — Planning complete (next: T1 scaffold)
**Feature slug:** `christmas-wishes`
**Spec:** `.10x/specs/2026-11-25-christmas-wishes-design.md` (approved 2026-11-25)
**Last updated:** 2026-11-25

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
| 4 Implementation | Not started |
| 5 Verification | Not started |
| 6 Delivery | Not started |

## Blockers
None.

## Tasks (details: decisions/engineering-manager/christmas-wishes.md)
- [ ] T1 Scaffold monorepo
- [ ] T2 core: types, validation, normalization
- [ ] T3 core: rules, state machine, job
- [ ] T4 core: email/SMS rendering
- [ ] T5 local-backend: RPC, repo, Outbox, seed
- [ ] T6 local-backend: admin page
- [ ] T7 worker API
- [ ] T8 web: shell, i18n, theme, content pages
- [ ] T9 web: wishes + claim form
- [ ] T10 web: confirm + status pages
- [ ] T11 dev scripts + phone/tunnel guide
- [ ] T12 tests (unit, concurrency, worker, e2e) → M1 local version
- [ ] T13 apps-script adapters + setup
- [ ] T14 staging deploy → M2
- [ ] T15 link previews + analytics (P1)
- [ ] T16 SMS adapter (P1)
- [ ] T17 backups, digest, monitoring, runbook (P1)
- [ ] T18 verification (QA + security)
- [ ] T19 production → M3 soft launch
- [ ] T20 drop-off + courier modes (P2)
