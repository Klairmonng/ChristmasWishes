# Christmas Wishes
Volunteer Christmas gift drive site for ~25 children in the Blagoevgrad region (Bulgaria). Donors pick a child's wish
and give the gift; organizers collect and deliver. BG (default), MK, EN. GDPR applies; donors 18+.

## Stack & structure
- npm workspaces, TypeScript strict, Vitest 3, Node 24 dev machine (Windows).
- `packages/core`: platform-free rules (validation, claim state machine, job, email/SMS render, signed RPC, settings). Synchronous `Repo` port (Apps Script can't await).
- `apps/web`: Astro 5 static site, `[...locale]` routes, vanilla TS in `src/scripts/`, i18n in `src/i18n/{bg,mk,en}.json`.
- `apps/worker`: Cloudflare Worker serving static assets + `/api/*`, Turnstile, HMAC-signed RPC to backend, 30 s children cache.
- `apps/local-backend`: Node stand-in for Apps Script; JSON store `.local/data.json`, Outbox, admin page (stand-in for the Google Sheet).
- Planned prod: Worker → Google Apps Script → Google Sheets (tabs Children, Claims, Settings, Log, Queue, Messages); Brevo email/SMS.
- Alternative prod (branch `feature-cloudflare-admin`): `BACKEND=do` uses SQLite Durable Object `WishesStore` (`apps/worker/src/store/`); admin at `/admin` on the Worker behind Cloudflare Access (`apps/worker/src/admin/`); Cron Trigger runs the job; outbox table + alarm send via Brevo.
- Design source of truth: `.10x/specs/2026-11-25-christmas-wishes-design.md`; phase tracker `.10x/status.md`.

## Commands
- `npm run local`: build site, run backend (127.0.0.1:8788/admin) + worker (localhost:8787).
- `npm run local:cf`: Cloudflare backend locally (`wrangler dev --env cf`), admin at localhost:8787/admin, data in `.wrangler/state`.
- `npm test` (vitest), `npm run typecheck` (tsc + astro check), `npm run build -w @cw/web`.

## Conventions
- DOM via `textContent` only; no inline scripts (CSP). Sheet-bound text through `sheetSafe`.
- Every i18n key must exist in all three languages (test enforces).
- Settings may be partial/mistyped: always read via `resolveSettings` (memory repo does).
- README and `docs/`: plain language, no em dashes, few adjectives. User guides live in `docs/`; README is the index.

## Key decisions
- Organizer approval on by default: several donors may offer for one child; approving one declines the rest.
- Donor cancellation online off by default; per-donor limit 0 = none.
- Child address internal only, picked from `childAddresses` list; cleared with the list on data deletion date.
- Email texts editable per kind+lang (`settings.emailTexts`); greeting/buttons/footer fixed so links can't break.
- Local admin is only a test stand-in; in production the Google Sheet is the admin panel.
- Cloudflare /admin: Access JWT checked in the Worker; outside local `ADMIN_EMAILS` is required (free-mail `@domains` ignored). Local bypass only for loopback requests without proxy headers, and `local:cf` binds 127.0.0.1 because wrangler's Explorer API on the same port reads and writes DO storage. Never bind it to 0.0.0.0.
- Cloudflare store starts empty, also locally (organizers add children by hand). Local-only admin buttons: "Add test children" and "Delete all data on this computer" (needs the tick box). Organizer login setup: `docs/admin-access.md`.
- Production deploy: `env.production.build` runs `apps/worker/scripts/check-production-config.mjs`, which refuses `PASTE-` values, an empty `ADMIN_EMAILS`, a Turnstile test key or `workers_dev`. On the live /admin, `setupProblems` (`apps/worker/src/store/config.ts`) shows placeholders and a missing `TURNSTILE_SECRET` as yellow notes. Live site: misiadobro.org.
- Bounces: Brevo webhook to `/api/brevo-events` (`apps/worker/src/brevo-events.ts`), on only with `BACKEND=do` and `BREVO_WEBHOOK_SECRET` (16+ chars, as the last path segment `/api/brevo-events/SECRET` (Brevo's form refuses user:pass@ URLs), or Basic/Bearer). Stored in `email_bounces`, matched to claims by email, pruned after 60 days and on data deletion.
- Email placeholders: `EMAIL_PLACEHOLDER_GUIDE` in `packages/core/src/render.ts` is the one source (admin guide table; `docs/email-texts.md` table mirrors it).

## How we work
- Run /record at the end of each train of thought. Start new windows with /handoff.
- When a window nears ~250k to 300k tokens of context, run /record and start fresh instead of continuing.
- Split large tasks with independent parts across subagents (/delegate).
- Session state lives in todo.md, handoff.md and history.md, not in this file.
- Branches: work on `feature`, PR into `dev`; `main` is release.
