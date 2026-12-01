# History
(newest first)

## 2026-11-29: Admin form fix, placeholder guide, empty local start, access guide
- Did: admin `Referrer-Policy: same-origin` and `sameOrigin` accepts `Origin: null` only with `Sec-Fetch-Site: same-origin` (`apps/worker/src/admin/handler.ts`); placeholder guide table on /admin with live examples (`EMAIL_PLACEHOLDER_GUIDE`, `emailPlaceholderValues` in `packages/core/src/render.ts`, `StoreCore.placeholderExamples`); README placeholder table and tunnel steps; local store starts empty, local-only "Delete all data on this computer" (`/admin/delete-all`, tick box), "No children yet" hint, Sign out link (`/cdn-cgi/access/logout`); `docs/admin-access.md` step-by-step Access guide.
- Decided: no auto-seeding of test children anywhere, because organizers add children by hand and the demo should look like the live site.
- Decided: Access app needs both paths `admin` and `admin/*` (Cloudflare docs: a `/*` wildcard does not cover the parent path).
- Learned: with `Referrer-Policy: no-referrer`, Chromium and Firefox both send `Origin: null` on same-origin form POSTs; every admin form was refused before the fix. Tests that set Origin by hand did not catch it.
- Learned: on Windows, TaskStop ends only the bash wrapper of `npx wrangler dev`; the node and workerd children keep running and wrangler restarts workerd when it dies. Stop the whole tree with `taskkill /T /F /PID <npx pid>`.
- Learned: cloudflared resolves `localhost` to `[::1]` first; with the site on 127.0.0.1 use `--url http://127.0.0.1:8787`.
- Learned: new Zero Trust accounts do not have One-time PIN; it must be added under Integrations, Identity providers.

## 2026-11-29: Cloudflare admin smoke test and security pass
- Did: ran `wrangler dev --env cf` (offer, CSRF negatives, approve, outbox, `/__scheduled` all fine); hardened `/admin` (`apps/worker/src/admin/handler.ts`, `access.ts`, `actions.ts`, `page.ts`, `store/core.ts`); new tests `store.test.ts`, `admin-handler.test.ts`, helper `store-helpers.ts`; README section on keeping /admin safe.
- Decided: `ADMIN_EMAILS` required outside local and free-mail `@domain` entries ignored, because a too-wide Access policy (Everyone + one-time PIN) would otherwise open /admin.
- Decided: local bypass needs loopback Host, loopback or absent CF-Connecting-IP, and no proxy headers; `dev:cf` binds 127.0.0.1; `cf` env has `workers_dev`/`preview_urls` off.
- Decided: 403s on the live site give no reason (logged instead); admin responses add HSTS, COOP, CORP, Permissions-Policy; email previews get CSP `sandbox` and no remote images; POSTs must be form-encoded and under 200 kB; admin fields length-capped.
- Decided: audit trail visible on /admin ("Recent changes"), CSV downloads logged; email addresses and phone numbers redacted from send errors before they reach the log or outbox.
- Learned: in wrangler dev, `request.url` follows the client's Host header and a client-sent `CF-Connecting-IP` is passed through, so no header proves a request is local.
- Learned: wrangler dev serves a Local Explorer API at `/cdn-cgi/local/explorer/api` on the same port; it runs SQL on DO storage and is guarded only by a Host check.
- Learned: `node:sqlite` `StatementSync.columns()` needs Node 22.16+; `all()` works for every statement, so the test adapter uses only that (this machine has Node 22.14).

## 2026-11-26: All-Cloudflare backend (Durable Object), first pass
- Did: branch `cloudflare-backend` from `origin/google-sheets-backend`; `dispatchRpc` in `packages/core/src/rpc.ts`; DO store in `apps/worker/src/store/*`; admin on the Worker in `apps/worker/src/admin/*`; `backend.ts` switch; cron in `index.ts`; `wrangler.jsonc` envs `cf` and `production`; `npm run local:cf`; tests `sql-repo.test.ts`, `access.test.ts` (162 pass).
- Decided: SQLite Durable Object, not D1, because its SQL API is synchronous like core's Repo and one object = one lock.
- Decided: Mailer queues into an `outbox` table and an alarm sends via Brevo `fetch`, because core sends synchronously and Workers can only fetch async.
- Decided: SqlRepo caches rows in memory (write-through), because only the DO writes and full scans per tick would eat the free 5M rows-read/day.
- Decided: /admin checks the Access JWT itself (fails closed), plus optional ADMIN_EMAILS, an Origin check and an HMAC CSRF token keyed by a random key in DO meta.
- Decided: sent outbox rows drop the text and mask the address; pruned after 30 days and after data deletion (GDPR).
- Learned: `resolveSettings` returns arrays shared with DEFAULT_SETTINGS; clone the result before handing it out (memory repo has the same issue).
- Learned: Node 24 `node:sqlite` works in vitest and stands in for `ctx.storage.sql` in tests.
- Learned: DO `jurisdiction('eu')` keeps data in the EU; changing it later means a new empty store.

## 2026-11-26: Client feedback round, settings and editable emails
- Did: organizer approval queue (statuses `pending`, `declined`; `packages/core/src/rules.ts`, `job.ts` `declineOtherOffers`), admin queue sorted by child then date (`apps/local-backend/src/admin.ts`).
- Did: settings `emailConfirmation`, `organizerApproval`, `fields` (required/optional/off), `childCodePrefix` + `nextChildCode`, `donorCancellation`, `maxClaimsPerDonor` 0=none, `giftBudgetHintEnabled` + localized `giftBudgetHint`, `childAddresses`, `emailTexts` (`packages/core/src/settings.ts`, `types.ts`).
- Did: editable donor emails with placeholders, `defaultEmailText`, admin preview `/admin/email-preview/:kind/:lang` (`render.ts`).
- Did: package label (child name, age, code) on status page/emails/FAQ; gift code hidden until confirmed; FAQ cancel item hidden via `data-only-when`.
- Did: commits `4ddaf4a`, `75f46f2` on `feature`, pushed; PR #1 feature→dev (Auto-fix on; no CI in repo).
- Decided: decline other offers automatically on approval, because waiting donors could otherwise never pick another child.
- Decided: budget hint is full organizer-written text (BG/MK/EN); old string values migrate to the old sentence.
- Learned: worker caches children/settings 30 s; backend validation error now clears it and the form reloads settings.
- Learned: rebuilding `apps/web/dist` while wrangler reloads can leave it serving 404s; restart `npm run local`.
- Learned: user tests the local site in parallel; don't reset `.local/data.json`. Budget hint in local data is "0" (user's value).
- Learned: Bash heredocs with long Python fail in this tool; write scripts to scratchpad and run them.
