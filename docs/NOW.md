# NOW — 2d-basic-games

- **Last updated:** 2026-11-27
- **Current milestone:** Plan 05 (`05-block-breaker`) archived; **ready to design Plan 06 (`06-ring-escape`)** in the next session (`games/block-breaker/` shipped with 7 atomic commits, full test coverage, and Desktop + Mobile Visual QA).

## Next, in Order
1. **Fresh Session (NOW):** Read `docs/NOW.md`, `docs/ARCHITECTURE.md`, and `.agents/skills/plan-feature/SKILL.md`, then design `docs/plans/active/06-ring-escape.md` (`games/ring-escape/` — deterministic `120 Hz` 9:16 rotating-gap ring escape game) following the 2-phase planning protocol.
2. **Future (Out of Scope Now):** Implement `06-ring-escape`, then plan/implement `07-territory-battle` and the headless video + AI-edit automation pipeline.

## Fresh-Session Opener (Copy to Next Session)
> `docs/NOW.md`, `docs/ARCHITECTURE.md`, `docs/INVARIANTS.md` ve `.agents/skills/plan-feature/SKILL.md` dosyalarını oku. Mevcut `games/weapon-ball` ve `games/block-breaker` mimarisini referans alarak `games/ring-escape/` oyunu için atomik commit dizisi içeren `docs/plans/active/06-ring-escape.md` planını tasarla; plan onaylanana kadar uygulama kodu yazma.

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Weapon Ball (`games/weapon-ball/`):** `120 Hz` headless physics, 8 weapons, 4 presets + 2-tab Minimal Arcade Studio (2–12 fighters, custom teams, arena rules, `localStorage` + JSON import/export), `9:16` (`1080×1920`) Canvas 2D, optional circular `avatarUrl` + `badge`/`ring` HP, and `window.__WEAPON_BALL_DRIVER__`.
- **Block Breaker Race (`games/block-breaker/`):** `120 Hz` adaptive-substep Circle-AABB & ramp physics, 8 core abilities + 2-ability Fusion, `lanes-vertical` / `lanes-stacked` / `shared-pit` layouts, 4 presets, 2-tab Minimal Arcade Studio (`bb_custom_scenarios_v1`), pitch-escalating `@games/audio`, and `window.__BLOCK_BREAKER_DRIVER__`.

## Open Questions
- None.

## Standing Context (Read Only When Needed)
- Archived Block Breaker Race Plan: [`docs/plans/archive/05-block-breaker.md`](./plans/archive/05-block-breaker.md)
- Archived Minimal Arcade UI Overhaul Plan: [`docs/plans/archive/04-minimal-arcade-ui-overhaul.md`](./plans/archive/04-minimal-arcade-ui-overhaul.md)
- Archived Weapon Ball Custom Modes & Teams Plan: [`docs/plans/archive/03-weapon-ball-custom-modes-teams.md`](./plans/archive/03-weapon-ball-custom-modes-teams.md)
- Archived Weapon Ball Plan: [`docs/plans/archive/02-weapon-ball-mvp.md`](./plans/archive/02-weapon-ball-mvp.md)
- Archived Repo & Hub Plan: [`docs/plans/archive/01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
