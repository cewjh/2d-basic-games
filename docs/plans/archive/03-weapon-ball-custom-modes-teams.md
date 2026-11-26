# Plan 03 — Weapon Ball Team System Fixes, Visualization & Custom Mode Builder

- **Status:** Archived (Completed 2026-11-27)
- **Scope:** `games/weapon-ball/` (simulation, canvas renderer, UI controls, local persistence, tests, and docs)
- **Non-Goals:** Do NOT modify `packages/core/*`, `packages/audio/*`, `apps/hub/*`, or existing `games/weapon-ball/scenarios/*.json` schemas.

## Locked Decisions
1. Keep all scenario validation, clamping, and team helper logic pure inside `games/weapon-ball/src/sim/scenario.ts` (zero DOM, Canvas, Audio, or nondeterministic APIs).
2. Preserve 100% RNG sequence and determinism for all 4 built-in presets (`1v1-classic`, `battle-royale-8`, `teamfight-2v2`, `boss-raid`).
3. Persist custom scenarios in `localStorage` via `games/weapon-ball/src/ui/storage.ts` (stripping ephemeral `blob:` URLs) with JSON import/export support.
4. Follow `design-system/2d-basic-games/MASTER.md` tokens, inline SVG icons, `:focus-visible`, and `prefers-reduced-motion` rules strictly.

## Atomic Commit Checklist
- [x] **Commit 1:** `feat(weapon-ball): fix team winner resolution and add scenario validator`
  - Proof: `npm run typecheck && npm test -- games/weapon-ball`
- [x] **Commit 2:** `feat(weapon-ball): render team rings, grouped team HUD, and 12-fighter grid`
  - Proof: `npm run typecheck && npm test -- games/weapon-ball`
- [x] **Commit 3:** `feat(weapon-ball): add custom scenario builder, team editor, and persistence`
  - Proof: `npm run verify`
- [x] **Commit 4:** `docs(weapon-ball): document custom mode builder and archive plan`
  - Proof: Browser Visual QA (`1440x900` + `390x844`, `0` console errors) + `npm run verify`
