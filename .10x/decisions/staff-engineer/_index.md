# Staff Engineer — Index

## Standards (all features)
- TypeScript `strict`, ESM, npm workspaces. Node ≥ 20 (dev machine: 24).
- Tests: Vitest (unit/integration), `@cloudflare/vitest-pool-workers` for the Worker, Playwright for e2e.
- Formatting: Prettier defaults (printWidth 110). LF line endings (`.gitattributes`).
- No secrets in the repo: `.dev.vars`, `.clasprc.json`, `.local/` are git-ignored.
- Errors cross boundaries as `{ error: <code>, fields? }` with codes from `core/errors.ts`.
- Logs: event names + ids only, never donor data.
- UI text only via i18n dictionaries; no hard-coded user-facing strings.

## Active features
| Slug | Status | File |
|---|---|---|
| `christmas-wishes` | Design complete (2026-11-25) | [christmas-wishes.md](christmas-wishes.md) |
