# Engineering Manager — christmas-wishes

**Date:** 2026-11-25 · Tasks ≤ ½ day · Priorities from `product-manager/christmas-wishes.md`

## Milestones
| Milestone | Target | Exit criteria |
|---|---|---|
| M1 Local version | 30 Nov | `npm run local` runs the full donor + admin flow with Outbox; unit + concurrency + e2e green |
| M2 Staging | 3 Dec | Real Sheet + Apps Script + Brevo + Turnstile on a Cloudflare preview; concurrency test on Apps Script green |
| M3 Soft launch (P0) | 5–6 Dec | QA + security sign-off; production deployed on the custom domain |
| M4 Full launch (P1) | 9 Dec | SMS, reminders, previews, monitoring, backups live |
| M5 Deletion | before 31 Jan 2027 | Deletion job verified on staging |

## Tasks
| # | Task | Tier | Est. | Depends on | Target |
|---|---|---|---|---|---|
| T1 | Scaffold monorepo (workspaces, TS, Vitest, Prettier, .gitignore) | P0 | 2 h | — | 26 Nov |
| T2 | core: types, errors, settings, validation, normalization | P0 | 3 h | T1 | 26 Nov |
| T3 | core: claim rules, state machine, job (expiry, notifications, reminders, resend, deletion) | P0 | 4 h | T2 | 27 Nov |
| T4 | core: email/SMS rendering BG/MK/EN + key check | P0 | 4 h | T2 | 27 Nov |
| T5 | local-backend: RPC + HMAC, file repo, mutex, Outbox, seed of 25 fictional children | P0 | 4 h | T3, T4 | 28 Nov |
| T6 | local-backend: admin page (children, claims, settings, Outbox, clock, run job, reset) | P0 | 4 h | T5 | 28 Nov |
| T7 | worker: routes, validation, Turnstile, signing, cache, rate limit, headers, health | P0 | 4 h | T2 | 28 Nov |
| T8 | web: Astro + i18n + theme tokens + fonts + layout; home, FAQ, privacy, 404 | P0 | 4 h | T1 | 29 Nov |
| T9 | web: wishes list + filters, claim form | P0 | 4 h | T7, T8 | 29 Nov |
| T10 | web: confirm + status pages, closed state, progress counter | P0 | 4 h | T9 | 30 Nov |
| T11 | dev scripts (`dev`, `local`), tunnel + phone-testing guide | P0 | 1 h | T6, T10 | 30 Nov |
| T12 | tests: core unit, concurrency, worker, Playwright e2e | P0 | 4 h | T11 | 30 Nov |
| T13 | apps-script: SheetRepo, LockService, Brevo adapters, `doPost`, triggers, setup script (tabs, dropdowns, protection); redirect spike | P0 | 4 h | T3, T4 | 1 Dec |
| T14 | Staging deploy: Sheet, clasp, Worker preview, Brevo domain auth, Turnstile keys | P0 | 3 h | T13 + user accounts | 2–3 Dec |
| T15 | Link previews (OG images per language), cookieless analytics | P1 | 2 h | T10 | 3 Dec |
| T16 | SMS adapter + provider decision | P1 | 2 h | T13 + SMS account | 4 Dec |
| T17 | Backups, digest, uptime monitor, runbook | P1 | 2 h | T14 | 4 Dec |
| T18 | Verification: QA report + security review | P0 | 4 h | T14 | 4 Dec |
| T19 | Production: domain, DNS, email auth, deploy, go/no-go | P0 | 3 h | T18 + domain | 5–6 Dec |
| T20 | Drop-off + courier modes (switched off) | P2 | 3 h | T10, T13 | if time allows before 15 Dec |

## User-owned steps (I can't create accounts or enter passwords)
| Step | Needed by |
|---|---|
| Google account for the Sheet + Apps Script (2FA on), run `clasp login` once | 1 Dec |
| Cloudflare account (free) + Turnstile site; run `wrangler login` once | 1 Dec |
| Brevo account (free) | 1 Dec |
| SMS provider account (Brevo SMS or Bulgarian gateway) | 3 Dec |
| Buy domain | 3 Dec (DNS and email authentication need ~1 day) |
| Children data (25 rows) + guardian consent; gift budget hint | 4 Dec |
| Privacy controller name + contact email; Macedonian text review | 4 Dec |

## Risks to schedule
- Account setup slips → staging slips. Mitigation: local version needs none; list sent to the user now.
- Apps Script redirect/quirks → first thing in T13.
