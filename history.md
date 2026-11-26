# History
(newest first)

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
