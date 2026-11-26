# History
(newest first)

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
