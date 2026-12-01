# NOW — 2d-basic-games

- **Last updated:** 2026-12-01
- **Current milestone:** Plan 11 (`Territory Battle — Flexible swarm-clash Mode & Dynamic N-Team Voronoi Maps`) completed & archived. Shared 9:16 watch-only spectator standards remain in [`docs/SPECTATOR_UX_PRINCIPLES.md`](./SPECTATOR_UX_PRINCIPLES.md) for the remaining games (`weapon-ball`, `block-breaker`, `ring-escape`).

## Next Steps
- Audit and polish the next game (`games/weapon-ball/` or user's chosen order) against [`docs/SPECTATOR_UX_PRINCIPLES.md`](./SPECTATOR_UX_PRINCIPLES.md) and [`design-system/2d-basic-games/MASTER.md`](../design-system/2d-basic-games/MASTER.md).

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Cloudflare Edge & Deployment:** Assets-only Worker `2d-basic-games` (`wrangler.jsonc`: `./dist`, `auto-trailing-slash`, `404-page`) at `https://2d-basic-games.cewjh-i.workers.dev`; `public/_headers` enforces `X-Frame-Options: SAMEORIGIN` and iframe-safe CSP; Cloudflare Workers Builds CI/CD active (`npm run verify` + `npx wrangler deploy`).
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Watch-Only Spectator UX Standard (`docs/SPECTATOR_UX_PRINCIPLES.md`):** Presentation-only T0–T4 juice (`hit-stop`, `slow-mo`, `1.04–1.16×` clamped zoom, `trauma²` roll shake) keeps `src/sim/` 100% deterministic; CVD-safe `#D946EF` 4th team palette, `computeRoundedShares()` exact `100%` rounding, WCAG-safe flashes, and `prefers-reduced-motion` support.
- **Territory Battle (`games/territory-battle/`):** Broadcast 9:16 HUD with ghost-bar & leader crown, dynamic `N`-team Voronoi + Lloyd maps, 4 modes (`pong-wars`, `cannon-wheel`, `120°` shape-coded `rps-arena`, and custom `2–4` team Frontier-Push `swarm-clash` with configurable `unitHp` `1..6` default `1`), `1×/2×` dock speed & `"Temiz Sahne"` controls.
- **Unified Random Seed, Lock & Copy (All 4 Games + Hub):** Initial boot, built-in preset switches, and Reset (`R`, dock button, Hub `RESET`) generate a fresh random seed by default (preset JSON seeds serve strictly as Vitest determinism fixtures); `"Tohumu Sabitle"`, manual apply, saved custom scenarios, and headless drivers preserve exact seeds, with an icon-only clipboard copy button in `Gelişmiş Ayarlar`.

## Open Questions
- None (awaiting user's choice of next game for Spectator UX overhaul).

## Standing Context (Read Only When Needed)
- Spectator UX Principles: [`docs/SPECTATOR_UX_PRINCIPLES.md`](./SPECTATOR_UX_PRINCIPLES.md)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
- Archived Plans: [`11-swarm-clash-mode.md`](./plans/archive/11-swarm-clash-mode.md) | [`10-territory-battle-ux-polish.md`](./plans/archive/10-territory-battle-ux-polish.md) | [`09-cloudflare-workers-deployment.md`](./plans/archive/09-cloudflare-workers-deployment.md) | [`08-territory-battle.md`](./plans/archive/08-territory-battle.md) | [`07-custom-audio-studio.md`](./plans/archive/07-custom-audio-studio.md) | [`06-ring-escape.md`](./plans/archive/06-ring-escape.md) | [`05-block-breaker.md`](./plans/archive/05-block-breaker.md) | [`04-minimal-arcade-ui-overhaul.md`](./plans/archive/04-minimal-arcade-ui-overhaul.md) | [`03-weapon-ball-custom-modes-teams.md`](./plans/archive/03-weapon-ball-custom-modes-teams.md) | [`02-weapon-ball-mvp.md`](./plans/archive/02-weapon-ball-mvp.md) | [`01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
