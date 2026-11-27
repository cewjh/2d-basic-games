# NOW — 2d-basic-games

- **Last updated:** 2026-11-27
- **Current milestone:** Plan 04 documented & awaiting approval ([`docs/plans/active/04-minimal-arcade-ui-overhaul.md`](./plans/active/04-minimal-arcade-ui-overhaul.md) — Minimal Arcade UI/UX Overhaul for `apps/hub` + `games/weapon-ball/`). Plan 03 complete & archived (47 tests passing).

## Next, in Order
1. **Active (Awaiting Approval):** Implement [`docs/plans/active/04-minimal-arcade-ui-overhaul.md`](./plans/active/04-minimal-arcade-ui-overhaul.md) in 4 atomic commits (`Hub` minimal chrome, `Weapon Ball` clean HUD, 2-tab Settings + `<select>` polish, `MASTER.md` alignment + Visual QA).
2. **Next Game (`03-block-breaker`):** Plan & implement under `games/block-breaker/` following `plan-feature` and `add-new-game` skills.
3. **Future (Out of Scope Now):** `04-ring-escape`, `05-territory-battle`, then headless video + AI-edit automation pipeline.

## Fresh-Session Opener (Copy to Next Session)
> `docs/NOW.md` ve `docs/plans/active/04-minimal-arcade-ui-overhaul.md` dosyalarını oku. Plan 04 commit'lerini sırayla uygula, `npm run verify` ve `1440×900` + `390×844` tarayıcı görsel QA ile tamamla.

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Weapon Ball (`games/weapon-ball/`):** `120 Hz` headless physics, 8 weapons, 4 presets + Custom Mode & Team Studio (2–12 fighters, custom teams, arena rules, `localStorage` + JSON import/export), `9:16` (`1080×1920`) Canvas 2D, optional circular `avatarUrl` + `badge`/`ring` HP, and `window.__WEAPON_BALL_DRIVER__`.

## Open Questions
- None.

## Standing Context (Read Only When Needed)
- Active Plan 04: [`docs/plans/active/04-minimal-arcade-ui-overhaul.md`](./plans/active/04-minimal-arcade-ui-overhaul.md)
- Archived Weapon Ball Custom Modes & Teams Plan: [`docs/plans/archive/03-weapon-ball-custom-modes-teams.md`](./plans/archive/03-weapon-ball-custom-modes-teams.md)
- Archived Weapon Ball Plan: [`docs/plans/archive/02-weapon-ball-mvp.md`](./plans/archive/02-weapon-ball-mvp.md)
- Archived Repo & Hub Plan: [`docs/plans/archive/01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
