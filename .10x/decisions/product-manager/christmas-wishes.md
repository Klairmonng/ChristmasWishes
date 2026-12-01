# Product Manager — christmas-wishes

**Date:** 2026-11-25 · **Spec:** `.10x/specs/2026-11-25-christmas-wishes-design.md` (full requirements live there)

## Problem statement
Organizers in the Blagoevgrad region need every one of 25 children to get exactly one gift from one donor, with donors
recruited through shared links, without manual matching or double gifts.

## Users
| User | Needs |
|---|---|
| Donor (visitor from Viber/Facebook/Instagram) | See wishes, pick one fast on a phone, know it's legit, know what happens next |
| Organizer (volunteer) | See who gifts what, call donors to arrange pickup, update status, no technical work |
| Child / guardian | Privacy: no identifying info online |

## User stories (acceptance criteria in spec §7–§12)
1. As a donor I browse open wishes and filter by age/category.
2. As a donor I claim a wish; nobody else can claim it after me.
3. As a donor I confirm by email and get a private status page.
4. As a donor I can cancel while my claim is reserved or confirmed.
5. As a donor I get email (and optional SMS) when my gift is confirmed and delivered.
6. As an organizer I add children, publish them, and change claim statuses in the Sheet.
7. As an organizer I close the campaign with one checkbox.
8. As an organizer I'm alerted about new confirmed gifts with the child's details and the donor's details (name plus the form fields switched on in Settings) so I can reach the donor; error alerts carry no donor data. I delete these emails after the campaign.
9. As a tester I run the whole system locally with fake data and see every email/SMS in an Outbox.

## Success metrics
See spec §2: 0 double claims; all published children confirmed before the deadline; ≥ 90% confirmed within 24 h;
< 3 s load on mobile 4G; no public donor data; deletion done by 31 Jan 2027.

## Priority (nothing cut — order only)
| Tier | Items | Target |
|---|---|---|
| P0 launch-blocking | Wish list + filters, claim + lock, email confirm, status page + cancel, Sheet admin + status notifications (email), Turnstile + honeypot + rate limit, consent + privacy notice, BG/MK/EN, local version, staging, production | Soft launch ≈ 5–6 Dec |
| P1 launch week | SMS, reminders, resend links, progress counter, link previews, organizer alerts + digest, backups, uptime monitoring | By ≈ 9 Dec |
| P1-late | Data deletion job | Before 31 Jan 2027 |
| P2 switched off | Drop-off mode, courier mode with tracking link | Built if time allows before 15 Dec; otherwise next season |

## Decisions at spec review (2026-11-25)
- Spec approved as written, including §21 assumptions (SMS opt-in, only unconfirmed reservations expire, BG at `/`, donors 18+).
- Timing: soft launch ≈ 5–6 Dec, deadline stays 15 Dec (recommended default; user approved spec without choosing).

## User-owned inputs (needed before launch)
Children data + guardian consent; privacy controller name + contact email; Macedonian text review; gift budget hint;
domain choice; accounts: Google (Sheet + Apps Script), Cloudflare, Brevo, SMS provider.
