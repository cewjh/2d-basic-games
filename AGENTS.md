# AGENTS.md — 2d-basic-games

Modular 2D games playground monorepo (`Node v22.12.0`, `npm workspaces`, strict TypeScript, Vite MPA, Vitest).

## Commands

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server (opens Hub switcher) |
| `npm run build` | Build MPA bundle (`index.html`, `apps/hub`, `games/*`) |
| `npm run typecheck` | Run strict `tsc --noEmit` |
| `npm test` | Run Vitest unit tests (Node environment) |
| `npm run validate:manifests` | Validate `games/*/game.manifest.json` |
| `npm run setup:hooks` | Configure native `.githooks/` (`core.hooksPath`) |
| `npm run verify` | Full verification: `typecheck && test && validate:manifests && build` |

## Folder Map

- `apps/hub/` — Isolated `iframe` Hub switcher (`GameBridge` host, auto-discovers games).
- `packages/core/` — `@games/core`: deterministic PRNG, fixed-step clock, event ledger, manifest validator, `GameBridge`, visual config.
- `packages/audio/` — `@games/audio`: procedural Web Audio synthesizer with headless Node fallback.
- `games/<slug>/` — Self-contained game folders (`game.manifest.json`, `index.html`, `src/sim/`, `src/render/`, `tests/`).
- `assets/packs/` — License-safe shared assets (`assets/custom/` is gitignored).
- `scripts/` — Hook installers and manifest/commit validators.
- `docs/` — Architecture, invariants, live handoff (`NOW.md`), active/archived plans.
- `design-system/` — Locked visual tokens & anti-slop UI contract (`MASTER.md`).
- `wrangler.jsonc` — Cloudflare Workers Static Assets config (`dist/`, `404-page`, `auto-trailing-slash`).
- `public/` — Static edge files copied verbatim to `dist/` (`_headers`, `_redirects`, `404.html`, `favicon.svg`, `robots.txt`).
- `.agents/skills/` — On-demand procedural skills.

## Forbidden Import Boundaries

1. `packages/*` MUST NOT import from `apps/*` or `games/*`.
2. `games/*/src/sim/` MUST NOT import or reference DOM (`window`, `document`), `Canvas`, `AudioContext`, `Math.random()`, or `Date.now()`.
3. `games/<a/>` MUST NOT import from `games/<b/>` (strict `1 game = 1 isolated folder`).

## UI Design Contract & Anti-Slop Rules

- Before modifying any UI (`apps/hub` or `games/*/src/ui/`), read [`design-system/2d-basic-games/MASTER.md`](./design-system/2d-basic-games/MASTER.md) and apply the global UI skills (`ui-ux-pro-max`, `frontend-design`, `design-system`, `web-design-guidelines`).
- Never use raw hex values in component CSS when semantic/component tokens exist, never use emojis as UI icons, never use `transition: all`, and always keep `:focus-visible` + `prefers-reduced-motion` compliant.

## 2-Phase Planning & Fresh-Session Token Protocol

- Active plans live in `docs/plans/active/`; completed plans move to `docs/plans/archive/`.
- `docs/NOW.md` (<60 lines) tracks live milestone status, locked decisions, and — when an active plan or next milestone is scheduled — next steps and a fresh-session handoff prompt (never speculative placeholder tasks).
- Execute plans in atomic commits strictly within the plan's file scope, running proof commands before checking off each commit.

## Git & Testing Rules

- Conventional Commits enforced by `.githooks/commit-msg` (`feat|fix|docs|chore|test|refactor|...`).
- Pre-commit runs `npm run typecheck`, `npm test`, and `npm run validate:manifests`.
- Never commit copyrighted assets, `assets/custom/`, `games/*/scenarios/local/`, `output/`, `renders/`, or video binaries.
- `npm run verify` MUST pass before handoff or merge.

## Cloudflare CI/CD & Edge Rules

- Production (`https://2d-basic-games.cewjh-i.workers.dev`) deploys from `main` via Cloudflare Workers Builds (`npm run verify` + `npx wrangler deploy`); PRs receive Preview URLs.
- Preserve `X-Frame-Options: SAMEORIGIN`, `frame-src 'self'`, `frame-ancestors 'self'`, CSP compatibility (Google Fonts, `data:`, `blob:`, `https:` avatars), and `not_found_handling: "404-page"`.
- Never run destructive Cloudflare mutations, DNS/billing changes, or touch unrelated Workers without explicit user approval; use [cloudflare-ops](./.agents/skills/cloudflare-ops/SKILL.md) for edge/CI tasks.

## Reference Docs & Skills

- Live Status & Handoff: [`docs/NOW.md`](./docs/NOW.md)
- Architecture: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- Invariants: [`docs/INVARIANTS.md`](./docs/INVARIANTS.md)
- Media & Audio Pipeline: [`docs/MEDIA_PIPELINE.md`](./docs/MEDIA_PIPELINE.md)
- Skills: [plan-feature](./.agents/skills/plan-feature/SKILL.md), [git-workflow](./.agents/skills/git-workflow/SKILL.md), [game-testing](./.agents/skills/game-testing/SKILL.md), [handoff](./.agents/skills/handoff/SKILL.md), [add-new-game](./.agents/skills/add-new-game/SKILL.md), [cloudflare-ops](./.agents/skills/cloudflare-ops/SKILL.md)
