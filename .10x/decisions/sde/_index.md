# SDE — Index

## Conventions in the code
- `packages/core` has no platform imports; adapters live in apps.
- All UI text from `apps/web/src/i18n/*.json`; email/SMS text from `packages/core/src/messages/*`.
- DOM built with `textContent` only (`h()` helper); no inline scripts (CSP).

## Active features
| Slug | Status | File |
|---|---|---|
| `christmas-wishes` | M1 local version done; T13+ pending | [christmas-wishes.md](christmas-wishes.md) |
