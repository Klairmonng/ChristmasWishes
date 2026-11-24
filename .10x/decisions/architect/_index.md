# Architect — Index

## Cross-cutting principles
- The Worker is the only public API; backends are swappable by config.
- Atomic rules run inside the backend lock.
- Platform code only in adapters; `core` has no platform imports.
- Tokens never in query strings; donor data never on public endpoints.

## ADRs
- [ADR-001](../../adrs/001-worker-apps-script-sheets.md) Worker → Apps Script → Sheets, shared core
- [ADR-002](../../adrs/002-local-backend.md) Local backend with the same RPC contract
- [ADR-003](../../adrs/003-astro-workers-static-assets.md) Astro static site on Workers static assets

## Active features
| Slug | Status | File |
|---|---|---|
| `christmas-wishes` | Design complete (2026-11-25) | [christmas-wishes.md](christmas-wishes.md) |
