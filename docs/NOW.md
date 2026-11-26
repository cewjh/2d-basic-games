# NOW — 2d-basic-games

- **Last updated:** 2026-11-27
- **Current milestone:** Plan 03 complete & archived (`games/weapon-ball/` team winner/HUD fixes, team ring & grouped HP rendering, 3-tab Custom Mode & Team Studio supporting 2–12 fighters, arena rules, `localStorage` persistence, and JSON import/export; 47 total tests passing and desktop + mobile Browser QA verified).

## Next, in Order
1. **Fresh Session #3 (NOW):** Plan & implement `03-block-breaker` under `games/block-breaker/` following `plan-feature` and `add-new-game` skills.
2. **Future (Out of Scope Now):** `04-ring-escape`, `05-territory-battle`, then headless video + AI-edit automation pipeline.

## Fresh-Session Opener (Copy to Next Session)
> `docs/NOW.md` ve `docs/ARCHITECTURE.md` dosyalarını oku. `plan-feature` ve `add-new-game` skill'lerine göre bir sonraki oyunumuz `03-block-breaker` için `docs/plans/active/03-block-breaker.md` planını oluştur, onayımdan sonra atomik commit'lerle uygula ve `npm run verify` + görsel QA ile tamamla.

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Weapon Ball (`games/weapon-ball/`):** `120 Hz` headless physics, 8 weapons, 4 presets + Custom Mode & Team Studio (2–12 fighters, custom teams, arena rules, `localStorage` + JSON import/export), `9:16` (`1080×1920`) Canvas 2D, optional circular `avatarUrl` + `badge`/`ring` HP, and `window.__WEAPON_BALL_DRIVER__`.

## Open Questions
- None.

## Standing Context (Read Only When Needed)
- Archived Weapon Ball Custom Modes & Teams Plan: [`docs/plans/archive/03-weapon-ball-custom-modes-teams.md`](./plans/archive/03-weapon-ball-custom-modes-teams.md)
- Archived Weapon Ball Plan: [`docs/plans/archive/02-weapon-ball-mvp.md`](./plans/archive/02-weapon-ball-mvp.md)
- Archived Repo & Hub Plan: [`docs/plans/archive/01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
