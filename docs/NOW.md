# NOW — 2d-basic-games

- **Last updated:** 2026-11-27
- **Current milestone:** Plan 01 complete & archived (`cewjh/2d-basic-games` repo, native `.githooks/`, CI, AI harness, `@games/core`, `@games/audio`, and `apps/hub` iframe switcher verified).

## Next, in Order
1. **Fresh Session #2 (NOW):** Execute [`02-weapon-ball-mvp.md`](./plans/active/02-weapon-ball-mvp.md) — build first game (`games/weapon-ball/`).
2. **Future (Out of Scope Now):** `03-block-breaker`, `04-ring-escape`, `05-territory-battle`, then headless video + AI-edit automation pipeline.

## Fresh-Session Opener (Copy to Next Session)
> `docs/NOW.md` ve `docs/plans/active/02-weapon-ball-mvp.md` dosyalarını oku. Sadece plandaki dosya kapsamı içinde kalarak Commit 1'den Commit 6'ya kadar sırayla uygula, her commit öncesi kanıt komutlarını çalıştırıp checkbox'ları işaretle. İş bitince görsel QA'yı doğrula, Plan 2'yi arşivleyip `docs/NOW.md` üzerinden handoff ver.

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Weapon Ball MVP:** `120 Hz` custom deterministic TS physics, 9:16 Canvas 2D, procedural Web Audio, 8 weapons, `fixed`/`pickup` + optional `introWheel`, optional ball customization (`avatarUrl` circle clip + `badge/ring` HP).

## Open Questions
- None.

## Standing Context (Read Only When Needed)
- Active Plan: [`docs/plans/active/02-weapon-ball-mvp.md`](./plans/active/02-weapon-ball-mvp.md)
- Archived Repo & Hub Plan: [`docs/plans/archive/01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
