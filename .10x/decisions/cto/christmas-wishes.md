# CTO — christmas-wishes

**Date:** 2026-11-25 · **Spec:** `.10x/specs/2026-11-25-christmas-wishes-design.md`

## Problem
A volunteer group needs to match 25 children's Christmas wishes to donors, exactly one donor per child, via a link
shared in chat groups and social media. Off-the-shelf forms can't lock a child once taken.

## Build vs buy
| Option | Verdict |
|---|---|
| Microsoft Forms / Google Forms | Rejected: no lock, no hiding taken children, MS Forms needs a paid connector for Sheets |
| Sign-up slot tools (SignUpGenius-style) | Rejected: no Bulgarian/Macedonian, no status tracking or SMS, ads, data on third-party servers |
| **Build: Cloudflare Worker + Apps Script + Google Sheets** | **Chosen.** €0 hosting, organizers keep a spreadsheet, real lock, full control of language/design/privacy |

## Tech direction
- Hosting: Cloudflare Workers (static assets + API), free plan. User confirmed: stay on Cloudflare.
- Backend: Google Apps Script web app over a private Google Sheet.
- Messaging: Brevo (email; SMS subject to Bulgaria check).
- Stack: TypeScript everywhere; Astro for the static site; shared `core` module.
- No paid plan or D1 migration planned for this 1–2 month campaign; expansion path kept open via adapters.

## Cost
Domain ≈ €10–30/year + ≈ 50 SMS. Everything else free tier.

## Timeline
Local version ≈ 30 Nov → staging ≈ 3 Dec → soft launch ≈ 5–6 Dec (chosen by default; user didn't object) →
gift deadline 15 Dec → data deletion 31 Jan 2027.

## Strategic risks
| Risk | Response |
|---|---|
| Tight window between launch and deadline | Soft launch ≈ 5–6 Dec; deadline is a Sheet setting |
| Dependence on user-created accounts (Google, Cloudflare, Brevo, domain) | Local version built first, needs no accounts; account setup list given to the user early |
| Volunteer organizers editing the Sheet | Dropdowns, protected columns, backups |
