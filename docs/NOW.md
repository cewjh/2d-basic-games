# NOW — 2d-basic-games

- **Last updated:** 2026-11-27
- **Current milestone:** Planning complete; workspace has only planning docs (no Git repo or code initialized yet).

## Next, in Order
1. **Fresh Session #1:** Execute [`01-repo-foundation.md`](./plans/active/01-repo-foundation.md) — initialize public GitHub repo `cewjh/2d-basic-games`, monorepo, AI harness, `@games/core`, `@games/audio`, and `apps/hub` switcher.
2. **Fresh Session #2:** Execute [`02-weapon-ball-mvp.md`](./plans/active/02-weapon-ball-mvp.md) — build first game (`games/weapon-ball/`).
3. **Future (Out of Scope Now):** `03-block-breaker`, `04-ring-escape`, `05-territory-battle`, then headless video + AI-edit automation pipeline.

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Weapon Ball MVP:** `120 Hz` custom deterministic TS physics, 9:16 Canvas 2D, procedural Web Audio, 8 weapons, `fixed`/`pickup` + optional `introWheel`, optional ball customization (`avatarUrl` circle clip + `badge/ring` HP).

## Open Questions
- None.

## Standing Context (Read Only When Needed)
- Repo & Hub Plan: [`docs/plans/active/01-repo-foundation.md`](./plans/active/01-repo-foundation.md)
- Weapon Ball Plan: [`docs/plans/active/02-weapon-ball-mvp.md`](./plans/active/02-weapon-ball-mvp.md)
