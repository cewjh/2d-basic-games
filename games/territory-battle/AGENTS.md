# `games/territory-battle` — Territory Battle

Isolated `9:16` deterministic territory conquest game (`120 Hz` fixed-step flat `Uint8Array` grid, adaptive substepping, O(N) `SpatialHashGrid`, Canvas 2D dirty-tile renderer, Web Audio).

## Module Layout

- `game.manifest.json` — Hub metadata (`id: "territory-battle"`, `aspectRatio: "9:16"`).
- `scenarios/` — Built-in presets (`classic-pong-wars`, `quad-cannon-wheel`, `rps-showdown`, `underdog-comeback`).
- `src/sim/` — Pure headless simulation (`types.ts`, `grid.ts`, `spatialHash.ts`, `physics.ts`, `scenario.ts`, `engine.ts`, `index.ts`) supporting `pong-wars`, `cannon-wheel`, and `rps-arena`.
- `src/render/` — Visual presentation (`themes.ts`, `assets.ts`, `particles.ts`, `wheels.ts`, `renderer.ts`) on `1080×1920`, using a `960×960` offscreen dirty-tile `renderedCells` cache.
- `src/audio/` — Cooldown-gated pentatonic captures, wheel ticks, core hits, and blasts (`soundMap.ts`).
- `src/ui/` — Bottom safe-dock, 2-tab Minimal Arcade Studio (`controls.ts`), and `tb_custom_scenarios_v1` `localStorage`/JSON persistence (`storage.ts`).
- `src/main.ts` — `requestAnimationFrame` driver, `GameBridge`, and `__TERRITORY_BATTLE_DRIVER__`.
- `tests/` — Determinism, mechanics, anti-tunneling, scenario/storage round-trip, and boundary tests.

## Invariants

1. `src/sim/` MUST NOT import or reference `window`, `document`, `Canvas`, `AudioContext`, `Math.random()`, `Date.now()`, or `performance.now()`.
2. Always use `createRng`, `FixedStepClock`, and `EventLedger` from `@games/core`.
3. Never import from `apps/*` or other `games/*`.
4. Sub-step balls/projectiles so `subStepDist <= Math.min(radius * 0.45, cellSize * 0.45)` and enforce `>= 0.14 * speed` perpendicular velocity nudge on reflections (anti-axis-lock).
5. In `cannon-wheel`, cap `storedAmmo <= 2048`, enforce `MAX_PROJECTILES = 160` via Heavy Shell condensation (`power: 1..16`), and force `release` after `4` consecutive multiplier hits or `storedAmmo >= 512`.
6. Renderer diffs `state.grid.cells` against its own `renderedCells: Uint8Array` mirror each frame so resets/steps never desync.
7. Never commit copyrighted avatars/logos or external audio/video binaries; use `createProceduralEmblemDataUrl` or runtime `ObjectURL`.

## Adding a Mode, Preset, or Theme

- **New Preset:** Add `<slug>.json` under `scenarios/`, import it in `src/main.ts`, and add it to `PRESET_SCENARIOS`.
- **New Theme:** Add the ID to `ThemeId` in `src/sim/types.ts`, validate in `src/sim/scenario.ts`, and add its palette in `src/render/themes.ts`.
- **New Mode:** Add the ID to `TerritoryMode` in `src/sim/types.ts`, validate in `src/sim/scenario.ts`, implement setup/step/win rules in `src/sim/engine.ts`, and add tests in `tests/mechanics.test.ts`.

## Verification

```sh
npm test -- games/territory-battle
```
