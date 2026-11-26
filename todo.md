# Todo
## Now
- Cloudflare backend: smoke-test `npm run local:cf` (offer, approve, emails in admin, `/__scheduled`); fix issues.
- Tests: `apps/worker/test/store.test.ts` (StoreCore, outbox, Brevo payload, admin actions, CSV) and `admin-handler.test.ts` (Access, local bypass, Origin, CSRF); DO path in `apps/worker/test/api.test.ts`.
- README: "Website on Cloudflare" section (account, Turnstile, Access app on /admin, AUD, Brevo, secrets, deploy), plain style.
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
- Cloudflare backend first pass: DO repo, outbox + Brevo, admin port with Access JWT + CSRF, CSV export, cron, wrangler envs; typecheck and 162 tests green; pushed.
