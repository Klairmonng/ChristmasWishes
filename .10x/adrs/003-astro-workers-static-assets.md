# ADR-003: Astro static site served by Workers static assets

**Status:** Accepted
**Date:** 2026-11-25
**Feature:** christmas-wishes
**Author:** 10x-Team (Architect + Staff Engineer)

## Context
~8 pages × 3 languages, per-language link-preview meta, mostly static content with a few interactive parts (filters,
forms, status). Must be fast on phones and in in-app browsers. Hosting must be Cloudflare free plan.

## Decision
- **Astro** (static output) with built-in i18n routing: Bulgarian at `/`, Macedonian at `/mk/`, English at `/en/`.
  Interactive parts are small vanilla TypeScript scripts (no UI framework).
- **One Cloudflare Worker with static assets** serves the Astro build and handles `/api/*` (`run_worker_first` only
  for `/api/*`), so static requests stay free and never invoke the Worker.
- Translations in JSON dictionaries per language; build fails if a key is missing.

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Plain HTML/JS, no build | Zero tooling | 3 languages × 8 pages duplicated by hand | Error-prone translations and meta |
| React/Vite SPA | Familiar | Heavier JS, worse link previews and first load | Unneeded for mostly static pages |
| Cloudflare Pages + Pages Functions | Well known | Two concepts; Cloudflare steers new projects to Workers static assets | One Worker is simpler to configure and test |

## Consequences
### Positive
- Near-zero JS on content pages; per-language HTML for link previews; one deployable on Cloudflare.
### Negative
- Astro build step in the toolchain.
### Risks
- Vite dev server host checks when tunnelling — use `npm run local` (built site via wrangler) for tunnel/phone tests.

## Dependencies
- ADR-001 (Worker is the API facade).
