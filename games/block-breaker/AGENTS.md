# `games/block-breaker` — Block Breaker Race

Isolated 9:16 deterministic block-breaking race (`120 Hz` adaptive-substep simulation, Canvas 2D, procedural Web Audio).

## Module Layout

- `game.manifest.json` — Hub metadata (`id: "block-breaker"`, `aspectRatio: "9:16"`).
- `scenarios/` — Built-in JSON presets (`1v1-classic`, `fusion-clash`, `quad-race-4`, `shared-pit-chaos`).
- `src/sim/` — Pure headless simulation (`types.ts`, `abilities.ts`, `course.ts`, `physics.ts`, `scenario.ts`, `engine.ts`, `index.ts`) supporting 2–4 racers, 8 abilities + 2-ability Fusion, and 3 layouts.
- `src/render/` — Visual presentation (`assets.ts`, `particles.ts`, `renderer.ts`) on `1080×1920`, including smooth lane cameras, 4 brick types, split-circle Fusion balls, and optional circular avatars.
- `src/audio/` — Maps `EventLedger` `SimEvent`s to `@games/audio` with depth pitch escalation and per-event cooldown throttling (`soundMap.ts`).
- `src/ui/` — Bottom safe-dock, 2-tab Minimal Arcade Studio (`controls.ts`), and `localStorage`/JSON persistence (`storage.ts`).
- `src/main.ts` — `requestAnimationFrame` driver, `GameBridge`, and `__BLOCK_BREAKER_DRIVER__` hook.
- `tests/` — Determinism, ability mechanics, anti-tunneling, scenario/storage round-trip, and headless boundary tests.

## Invariants

1. `src/sim/` MUST NOT import or reference `window`, `document`, `Canvas`, `AudioContext`, `Math.random()`, `Date.now()`, or `performance.now()`.
2. Always use `createRng`, `FixedStepClock`, and `EventLedger` from `@games/core`.
3. Never import from `apps/*` or other `games/*`.
4. Sub-step all ball motion by `<= Math.max(4, radius * 0.45)` to prevent tunneling at high velocities.
5. Never commit copyrighted avatars/logos; use `createProceduralEmblemDataUrl` or runtime `ObjectURL`.

## Adding a New Ability

1. Add the ability ID to `BallAbilityId` in `src/sim/types.ts`.
2. Add its label, color, base stats, and portmanteau tokens to `ABILITY_SPECS` in `src/sim/abilities.ts`.
3. Wire scaling/projectile/beam behavior in `src/sim/engine.ts` with Fusion coefficients and safe numerical caps.
4. Add visual rendering in `src/render/renderer.ts` (and FX in `src/render/particles.ts` if needed).
5. Add unit & Fusion tests in `tests/mechanics.test.ts`.

## Verification

```sh
npm test -- games/block-breaker
```
