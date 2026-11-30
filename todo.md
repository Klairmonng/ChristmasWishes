# Todo
## Now
- Work branch is now `feature-cloudflare-admin` (from `dev`; `feature/...` is impossible because a `feature` branch exists). Old `origin/cloudflare-backend` (955add3) is stale; delete it only if the user agrees. PRs target `dev`. Leave `sheet-job-on-edit` files alone.
- Demo side by side with the Sheet (8787): `npm run local:cloudflare` on another port (e.g. 8789), starts empty ("Add test children" button for the 25 made-up ones), emails captured (EMAIL_PROVIDER=log), bind 127.0.0.1 only, site via `cloudflared tunnel --url http://127.0.0.1:8789`; /admin is refused through the tunnel by design (open it on the computer); demo steps in `docs/cloudflare.md`; then tell session local_95f92f94 the command and port.
- Maybe: a "Delete child" button on /admin for children without offers (today organizers can only unpublish).
- Maybe: same placeholder guide on the local-backend admin and in the Sheet's Messages tab notes (apps-script belongs to another session).
- Tests: DO path in `apps/worker/test/api.test.ts`.
- Docs: "Website on Cloudflare" guide in `docs/` (account, Turnstile, Brevo, secrets, deploy), linked from README (marked "Not written yet"). Admin security is in `docs/cloudflare.md` and `docs/admin-access.md`.
- Before going live: follow `docs/admin-access.md` on the real account and check that the menu names still match.
- ADR-004 in `.10x/adrs/` for the Durable Object backend; list what needs the user's Cloudflare account.
- Ask the user before opening a PR from `cloudflare-backend` into `dev`.
- PR #2 (google-sheets-backend into dev): handled in another session.

## Next
- T14 staging deploy (Cloudflare Worker, Brevo, Turnstile keys).
- Native Macedonian review of `apps/web/src/i18n/mk.json` and `packages/core/src/messages/mk.ts`.
- Maybe: share admin rendering between `apps/local-backend/src/admin.ts` and `apps/worker/src/admin/page.ts` (duplicated now).

## Later
- Maybe: editable SMS texts and email greeting/sign-off.
- T15 to T20 per `.10x/decisions/engineering-manager/christmas-wishes.md`.

## Blocked / needs decision
- User accounts: Cloudflare (Access, Turnstile, domain), Brevo, SMS provider, domain. Google only for the Sheet fallback.
- Children data + guardian consent (must cover stored addresses); privacy contact; organizer name.
- Privacy notice must name Cloudflare as the storage processor if the Cloudflare backend is chosen.

## Done (last session)
- Smoke test of `local:cf` under wrangler dev: offer, approve, emails, cron all work.
- Admin security pass (see history.md 2026-11-29); `store.test.ts`, `admin-handler.test.ts`; 188 tests green.
