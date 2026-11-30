# NOW — 2d-basic-games

- **Last updated:** 2026-12-01
- **Current milestone:** Plan 09 (`Cloudflare Workers Static Assets & CI/CD`) completed & archived. Production is live at `https://2d-basic-games.cewjh-i.workers.dev` (Web Analytics RUM & Workers Builds GitHub CI/CD active: `main` -> production, PR -> preview, `npm run verify` + `npx wrangler deploy`).

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Cloudflare Edge & Deployment:** Assets-only Worker `2d-basic-games` (`wrangler.jsonc`: `./dist`, `auto-trailing-slash`, `404-page`, `workers_dev: true`, `preview_urls: true`) at `https://2d-basic-games.cewjh-i.workers.dev`; `public/_headers` enforces `X-Frame-Options: SAMEORIGIN`, iframe-safe CSP, immutable `/assets/*` cache, and `must-revalidate` HTML; `public/_redirects` redirects `/apps/hub*` → `/` (`301`); Cloudflare Web Analytics RUM beacon active; CI/CD active via Cloudflare Workers Builds (`npm run verify` + `npx wrangler deploy`, build cache on, excludes `docs/**`, `*.md`, `.agents/**`).
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Weapon Ball (`games/weapon-ball/`):** `120 Hz` headless physics, 8 weapons, 4 presets + 2-tab Minimal Arcade Studio, `9:16` Canvas 2D, optional circular `avatarUrl` + `badge`/`ring` HP, and `window.__WEAPON_BALL_DRIVER__`.
- **Block Breaker Race (`games/block-breaker/`):** `120 Hz` adaptive-substep Circle-AABB & ramp physics, 8 abilities + Fusion, 3 layouts, 4 presets, 2-tab Studio (`bb_custom_scenarios_v1`), and `window.__BLOCK_BREAKER_DRIVER__`.
- **Rotating Ring Escape (`games/ring-escape/`):** `120 Hz` adaptive-substep thick-arc & rounded gap-lip physics, `escape`/`race`/`elimination` × `classic`/`grow`/`turbo`/`split`, 4 presets, 4 themes, 5 MIDI melodies + Custom Audio Studio (`2d_basic_games_audio_v1`) via compressor-guarded `@games/audio`, 2-tab Studio (`re_custom_scenarios_v1`), and `window.__RING_ESCAPE_DRIVER__`.
- **Territory Battle (`games/territory-battle/`):** `120 Hz` flat `Uint8Array` grid (`24–48`), O(N) `SpatialHashGrid`, `pong-wars` / `cannon-wheel` (6-sector wheels, `MAX_PROJECTILES = 160` Heavy Shell condensation, anti-hoard release) / `rps-arena` (cyclic conversion/elimination + Endgame Surge), 4 presets, 4 themes, dirty-tile offscreen renderer, 2-tab Studio (`tb_custom_scenarios_v1`), and `window.__TERRITORY_BATTLE_DRIVER__`.

## Open Questions
- None.

## Standing Context (Read Only When Needed)
- Archived Cloudflare Deployment Plan: [`docs/plans/archive/09-cloudflare-workers-deployment.md`](./plans/archive/09-cloudflare-workers-deployment.md)
- Archived Territory Battle Plan: [`docs/plans/archive/08-territory-battle.md`](./plans/archive/08-territory-battle.md)
- Archived Custom Audio Studio Plan: [`docs/plans/archive/07-custom-audio-studio.md`](./plans/archive/07-custom-audio-studio.md)
- Archived Ring Escape Plan: [`docs/plans/archive/06-ring-escape.md`](./plans/archive/06-ring-escape.md)
- Archived Block Breaker Race Plan: [`docs/plans/archive/05-block-breaker.md`](./plans/archive/05-block-breaker.md)
- Archived Minimal Arcade UI Overhaul Plan: [`docs/plans/archive/04-minimal-arcade-ui-overhaul.md`](./plans/archive/04-minimal-arcade-ui-overhaul.md)
- Archived Weapon Ball Custom Modes & Teams Plan: [`docs/plans/archive/03-weapon-ball-custom-modes-teams.md`](./plans/archive/03-weapon-ball-custom-modes-teams.md)
- Archived Weapon Ball Plan: [`docs/plans/archive/02-weapon-ball-mvp.md`](./plans/archive/02-weapon-ball-mvp.md)
- Archived Repo & Hub Plan: [`docs/plans/archive/01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
