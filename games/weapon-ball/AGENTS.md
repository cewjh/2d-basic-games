# `games/weapon-ball` — Weapon Ball Battles

Isolated 9:16 deterministic arena battler (`120 Hz` simulation, Canvas 2D, procedural Web Audio).

## Module Layout

- `game.manifest.json` — Hub metadata (`id: "weapon-ball"`, `aspectRatio: "9:16"`).
- `scenarios/` — Built-in JSON presets (`1v1-classic`, `battle-royale-8`, `teamfight-2v2`, `boss-raid`).
- `src/sim/` — Pure headless simulation (`types.ts`, `weapons.ts`, `physics.ts`, `scenario.ts`, `engine.ts`, `index.ts`) supporting 2–12 fighters and custom team configs.
- `src/render/` — Visual presentation (`assets.ts`, `particles.ts`, `renderer.ts`) on `1080×1920`, including team rings, grouped team HP bar, and 2/3-column card grid.
- `src/audio/` — Maps `EventLedger` `SimEvent`s to `@games/audio` (`soundMap.ts`).
- `src/ui/` — Bottom safe-dock, 3-tab Mod & Takım Stüdyosu (`controls.ts`), and `localStorage`/JSON persistence (`storage.ts`).
- `src/main.ts` — `requestAnimationFrame` driver, `GameBridge`, and `__WEAPON_BALL_DRIVER__` hook.
- `tests/` — Determinism, combat mechanics/no-hang, scenario validation, storage/JSON round-trip, and headless boundary tests.

## Invariants

1. `src/sim/` MUST NOT import or reference `window`, `document`, `Canvas`, `AudioContext`, `Math.random()`, `Date.now()`, or `performance.now()`.
2. Always use `createRng`, `FixedStepClock`, and `EventLedger` from `@games/core`.
3. Never import from `apps/*` or other `games/*`.
4. Never commit copyrighted avatars/logos; use `createProceduralEmblemDataUrl` or runtime `ObjectURL`.

## Adding a New Weapon

1. Add the weapon ID to `WeaponId` in `src/sim/types.ts`.
2. Add its base stats and scaling rules in `src/sim/weapons.ts` (`WEAPON_SPECS` + scaling helpers).
3. Wire any special combat/projectile behavior in `src/sim/engine.ts`.
4. Add procedural canvas rendering in `src/render/renderer.ts`.
5. Add scaling and combat tests in `tests/mechanics.test.ts`.

## Verification

```sh
npm test -- games/weapon-ball
```
