# `games/ring-escape` — Rotating Ring Escape

Isolated 9:16 deterministic rotating-gap ring escape game (`120 Hz` adaptive-substep arc physics, Canvas 2D, melodic Web Audio).

## Module Layout

- `game.manifest.json` — Hub metadata (`id: "ring-escape"`, `aspectRatio: "9:16"`).
- `scenarios/` — Built-in JSON presets (`classic-escape`, `split-chaos`, `quad-race`, `elimination-ring`).
- `src/sim/` — Pure headless simulation (`types.ts`, `rings.ts`, `physics.ts`, `scenario.ts`, `engine.ts`, `index.ts`) supporting `escape`, `race`, and `elimination` modes × 4 bounce rules (`classic`, `grow`, `turbo`, `split`).
- `src/render/` — Visual presentation (`themes.ts`, `assets.ts`, `particles.ts`, `renderer.ts`) on `1080×1920`, including 4 palettes, arc shatter shards, trails, and optional circular avatars.
- `src/audio/` — Public-domain/scale MIDI sequences (`melodies.ts`) and cooldown-guarded melodic + custom-audio playback (`soundMap.ts`).
- `src/ui/` — Bottom safe-dock, 2-tab Minimal Arcade Studio (`controls.ts`), `Özel Müzik (MP3)` waveform/trim panel (`audioStudio.ts`), and `localStorage`/JSON persistence (`storage.ts`).
- `src/main.ts` — `requestAnimationFrame` driver, `GameBridge`, IndexedDB custom audio wiring (`@games/audio`), and `__RING_ESCAPE_DRIVER__`.
- `tests/` — Determinism, mechanics, anti-tunneling, scenario/storage round-trip, and boundary tests.

## Invariants

1. `src/sim/` MUST NOT import or reference `window`, `document`, `Canvas`, `AudioContext`, `Math.random()`, `Date.now()`, or `performance.now()`.
2. Always use `createRng`, `FixedStepClock`, and `EventLedger` from `@games/core`.
3. Never import from `apps/*` or other `games/*`.
4. Sub-step motion by `<= Math.max(3, Math.min(ball.radius * 0.4, ringThickness * 0.45))` and advance ring rotation synchronously on every substep.
5. Decide inner vs. outer ring normal exclusively from `prevDist` (side-memory) to prevent mid-ring trapping.
6. Never commit copyrighted avatars/logos or external audio binaries; use `createProceduralEmblemDataUrl` or runtime `ObjectURL`.
7. Custom audio tracks stay in browser IndexedDB (`2d_basic_games_audio_v1`); `ScenarioConfig` stores only `customAudioId?: string` and falls back to `melodyId` if missing.

## Adding a Melody or Bounce Rule

- **New Melody:** Add the ID to `MelodyId` in `src/sim/types.ts`, update validation in `src/sim/scenario.ts`, and append the `readonly number[]` MIDI array in `src/audio/melodies.ts`.
- **New Bounce Rule:** Add the ID to `BounceRule` in `src/sim/types.ts`, validate in `src/sim/scenario.ts`, wire the rule effect + safe numerical cap in `src/sim/engine.ts`, and add a test in `tests/mechanics.test.ts`.

## Verification

```sh
npm test -- games/ring-escape
```
