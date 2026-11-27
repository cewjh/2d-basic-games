# Plan 06: Rotating Ring Escape (`games/ring-escape`)

- **Status:** Active (Ready for Fresh-Session Execution)
- **Scope:** `games/ring-escape/` (new isolated game) + minor backwards-compatible synth additions in `packages/audio/` + final handoff docs (`docs/NOW.md`, archive plan)

---

## 1. Objective & Explicit Non-Goals

- **Goal:** Build **Rotating Ring Escape** (`games/ring-escape/`), a deterministic `120 Hz` 9:16 vertical rotating-gap ring escape game:
  - 3 orthogonal game modes (`escape`, `race`, `elimination`) × 4 bounce rules (`classic`, `grow`, `turbo`, `split`).
  - Concentric rotating thick rings with exact inner/outer arc reflection, rounded gap-lip Circle-Circle endpoint collision (*near-miss* physics), adaptive sub-stepping, ring tangential spin transfer, optional `shrinkRings`, optional `oppositeGap`, and 3 rotation patterns (`alternating`, `same`, `accelerating`).
  - 4 built-in presets (`classic-escape`, `split-chaos`, `quad-race`, `elimination-ring`), 4 visual palettes (`neon-prism`, `amber-forge`, `arctic-ice`, `solar-gold`), and 5 built-in public-domain / scale MIDI note sequences (`pentatonic`, `ode-to-joy`, `fur-elise`, `canon-d`, `mountain-king`) played through 3 procedural timbres (`marimba`, `bell`, `synth`) with master `DynamicsCompressorNode` protection in `@games/audio`.
  - Minimal Arcade 2-tab customization studio (`Toplar & Mod` + `Halkalar & Fizik`, `re_custom_scenarios_v1` `localStorage` + JSON import/export) conforming to `design-system/2d-basic-games/MASTER.md`, optional circular `avatarUrl` + `badge`/`ring` (`BallVisualConfig`), `GameBridge` Hub integration, `window.__RING_ESCAPE_DRIVER__`, and full determinism/mechanics/anti-tunneling/boundary tests.
- **Explicit Non-Goals (DO NOT DO in this plan):**
  - Do NOT implement custom music uploads (`.mid` parser, `.mp3`/`.wav` decoding/slicing, custom note text editor, `@spotify/basic-pitch`, `smplr`, `Tone.js`, or SoundFonts) — deferred intentionally to a dedicated future audio/music-studio plan. Keep `src/audio/melodies.ts` cleanly structured around `readonly number[]` MIDI note arrays so future custom tracks plug in cleanly.
  - Do NOT add Matter.js, Rapier2D, Box2D, PixiJS, or any new npm packages.
  - Do NOT implement Playwright/FFmpeg video export (only expose the clean `window.__RING_ESCAPE_DRIVER__` frame-stepping hook).
  - Do NOT modify `packages/core/*`, `apps/hub/*`, `games/weapon-ball/*`, `games/block-breaker/*`, `vite.config.ts`, `tsconfig.json`, `package.json`, or `.githooks/*`.
  - Do NOT commit any copyrighted images/logos/audio or media binaries.

---

## 2. Locked Decisions & Ruled-Out Alternatives

1. **Pure-TS 120 Hz Adaptive-Substep Arc Solver (Ruled Out: Matter.js / Rapier2D / Box2D):**
   - Fast `turbo` or bouncing balls easily tunnel through thin circular arcs on discrete ticks. Every `1/120 s` tick subdivides ball motion so per-substep displacement is `<= Math.max(3, Math.min(ball.radius * 0.4, ringThickness * 0.45))`, advancing ring rotation `ring.angle += ring.angularVel * subDt` synchronously on each substep.
   - Guarantees 0 WASM overhead, exact seed determinism via `@games/core` `createRng` + `FixedStepClock`, and fast headless Node tests.
2. **Exact Thick-Arc + Rounded Lip-Cap Physics & Side-Memory Resolution:**
   - Ring solid radial span is `[R - h, R + h]` (`h = thickness / 2`) outside each gap's angular window (`gapAngle ± gapWidthRad / 2`, plus `gapAngle + Math.PI ± gapWidthRad / 2` when `oppositeGap` is enabled).
   - Side resolution uses `prevDist` (previous substep distance from arena center): approaching from inside (`prevDist < R`) always clamps to inner wall `R - h - r` with inward normal; approaching from outside (`prevDist > R`) clamps to outer wall `R + h + r` with outward normal — eliminating mid-ring trapping or side-flipping.
   - Each gap endpoint (`gapAngle - gapHalf`, `gapAngle + gapHalf`, and opposite pair if enabled) is modeled as a circular cap of radius `h` centered at `(cx + R cos θ, cy + R sin θ)` and resolved via exact Circle-Circle collision for authentic near-miss lip bounces (`lip_bounce` event).
   - Solid-wall bounces add a small deterministic tangential spin kick (`ring.angularVel * R * tangentialCoupling`, e.g., `0.16`) so spinning rings visibly impart spin.
   - Escape detection triggers atomically when a ball moves outward across `R + h` while inside a gap angular span (with `prevDist < R + h` and `dist >= R + h`, or `dist > R + h + r * 0.2` after clearing the gap).
3. **Orthogonal `GameMode` × `BounceRule` Design (Ruled Out: Separate hardcoded engines per variant):**
   - `GameMode`:
     - `'escape'`: Solo or multi-ball layered breakout; escaping through a ring shatters that ring (`ring_break`), and clearing the outermost ring finishes the run.
     - `'race'`: 2–6 racers in a shared concentric stack; first racer to clear the outermost ring wins (`match_end`), tie-broken by rings cleared, then earliest progress.
     - `'elimination'`: 2–8 racers trapped inside 1–3 tight rotating rings; slipping through a gap eliminates the ball (`ball_eliminated`), and the last survivor inside wins.
   - `BounceRule`:
     - `'classic'`: Clean elastic bounce (`restitution`).
     - `'grow'`: `+1.2 px` radius per ring bounce, capped safely at `Math.min(maxBallRadius, activeGapChord * 0.44)` so escape stays physically possible.
     - `'turbo'`: `+35 px/s` speed per ring bounce up to `maxBallSpeed`.
     - `'split'`: Spawns a deterministic angled clone on ring break (or every `6` bounces in `'elimination'`) up to `maxBalls`, converting overflow waves into a `+12%` speed surge + `swarm_boost` event.
4. **Anti-Stall & Numerical Caps:**
   - `maxBalls` defaults to `24` (configurable `4..36` in Advanced Settings).
   - `maxBallSpeed` defaults to `1850 px/s` (configurable `600..2600`).
   - Minimum bounce speed floor (`240 px/s` with gravity, `360 px/s` in zero-g) + deterministic tiny `rng` tangential nudge when a bounce is nearly purely radial (`|cross| < 0.08 * speed`) prevents dead vertical loops.
   - Deterministic `maxDurationSec` (default `60s`, configurable `15..180s`) guarantees termination with deterministic winner resolution.
5. **Backwards-Compatible `@games/audio` Enhancement:**
   - Add `NoteTimbre = 'marimba' | 'bell' | 'synth'`, `midiToFreq(midiNote: number): number`, `playNote(freqHz: number, timbre?: NoteTimbre, durationSec?: number, intensity?: number)`, and `playRingBreak(progress?: number, intensity?: number)` to `packages/audio/src/synth.ts`, and re-export `NoteTimbre` and `midiToFreq` from `packages/audio/src/index.ts`.
   - Lazily route audio output through a single `DynamicsCompressorNode` when `typeof ctx.createDynamicsCompressor === 'function'` (falling back to `ctx.destination` if unavailable so existing headless/mock `AudioContext` tests keep passing untouched, while new tests verify compressor routing).
   - In `games/ring-escape/src/audio/soundMap.ts`, enforce per-event cooldowns (`ring_bounce >= 28ms`, `lip_bounce >= 32ms`, `ball_collide >= 40ms`, `ring_break >= 45ms`, max `4` voices/batch) and `minNoteGapMs = 55ms` so rapid rattling never races the melody sequence ahead.
6. **Minimal Arcade UI & Optional Personalization (`MASTER.md`):**
   - Strict compliance with `design-system/2d-basic-games/MASTER.md` (`--raw-carbon-*`, `--raw-signal-500`, Chakra Petch / Plus Jakarta Sans / JetBrains Mono, inline SVG icons only, no raw hex in component CSS, no `transition: all`, `:focus-visible`, `prefers-reduced-motion`, clean Turkish player-facing copy with zero developer jargon on the main viewport).
   - 2-tab Settings Drawer (`Toplar & Mod` + `Halkalar & Fizik`) with progressive disclosure (per-ball `Detay` for radius/avatar/badge + collapsed `<details>` `Gelişmiş Ayarlar` for Seed, Clone Cap, Time Limit, JSON Import/Export).
   - Default balls are 100% procedural; optional `avatarUrl` / runtime `ObjectURL` upload applies circular clip mask + `badge`/`ring` live counter (`BallVisualConfig` from `@games/core`), stripping `blob:` URLs before saving to `localStorage` (`re_custom_scenarios_v1`) or exporting JSON.

---

## 3. Exact Mechanics, Melodies & Themes Specification

### Game Modes (`GameMode`)

| Mode | Turkish Label | Racers | Ring Behavior on Escape | Win Condition & Tie-Breaker |
| :--- | :--- | :--- | :--- | :--- |
| `escape` | Kaçış | `1–4` | Ring shatters (`ring_break`); ball continues to next outer ring | Clearing outermost ring wins; timeout ranks by highest ring cleared, then outward distance |
| `race` | Yarış | `2–6` | Ring shatters (`ring_break`) for the stack; all racers compete for outer exit | First racer to exit outermost ring wins; timeout ranks by rings cleared, then outward distance |
| `elimination` | Eleme | `2–8` | Ring stays intact; ball passing through gap is marked eliminated (`ball_eliminated`) | Last active racer inside wins; timeout ranks by survival time, then bounce count |

### Bounce Rules (`BounceRule`)

| Rule | Turkish Label | Per-Bounce / Per-Break Effect | Safety Cap |
| :--- | :--- | :--- | :--- |
| `classic` | Klasik | Pure elastic bounce with `restitution` + tangential ring spin transfer | Speed clamped to `maxBallSpeed` |
| `grow` | Büyüyen | `+1.2 px` ball radius per solid/lip bounce | `Math.min(maxBallRadius, activeGapChord * 0.44)` |
| `turbo` | Turbo | `+35 px/s` speed boost per solid/lip bounce | Clamped to `maxBallSpeed` (`600..2600 px/s`) |
| `split` | Çoğalan | Clones ball at deterministic `±16°` spread on `ring_break` (or every `6` bounces in `elimination`) | `maxBalls` (`4..36`); overflow triggers `+12%` speed surge + `swarm_boost` |

### Ring Geometry & Physics Rules (`RingRulesConfig`)

- `ringCount`: `1..16` (evenly spaced between `innerRadius >= 95` and `outerRadius <= 456`)
- `ringThickness`: `8..20 px` (default `12`)
- `gapAngleDeg`: `18°..90°`
- `rotationSpeedDeg`: `15..160 °/s`
- `rotationPattern`: `'alternating' | 'same' | 'accelerating'`
- `shrinkRings`: `boolean` + `shrinkRatePxPerSec` (`0..30 px/s`, default `12`, floor `MIN_INNER_RADIUS = 95`)
- `oppositeGap`: `boolean` (opens a second symmetric gap at `gapAngle + π`)
- `gravity`: `0..1400 px/s²` (default `520`)
- `restitution`: `0.85..1.12` (default `1.0`)
- `ballCollisions`: `boolean` (elastic equal-or-radius-weighted ball-to-ball collisions)

### Built-in Melodies (`src/audio/melodies.ts`) & Timbres (`NoteTimbre`)

- Stored strictly as `readonly number[]` MIDI note sequences (no external `.wav`/`.mp3` files or network fetches):
  - `pentatonic` — **Yükselen Pentatonik** (C4–E6 ascending major pentatonic sequence)
  - `ode-to-joy` — **Neşeye Övgü** (Beethoven, Symphony No. 9 — public domain)
  - `fur-elise` — **Für Elise** (Beethoven — public domain)
  - `canon-d` — **Canon in D** (Pachelbel — public domain)
  - `mountain-king` — **Dağ Kralı** (Grieg, *In the Hall of the Mountain King* — public domain)
- Played via `@games/audio` `playNote(midiToFreq(midi), timbre, durationSec, intensity)` with 3 timbres:
  - `'marimba'` — warm woody fundamental + 4× harmonic overtone, fast percussive exponential decay
  - `'bell'` — crystalline fundamental + 2× & 3× harmonics with shimmering decay
  - `'synth'` — crisp triangle/saw hybrid pluck with clean exponential envelope

### Visual Palettes (`src/render/themes.ts`)

| Theme ID | Turkish Label | Ring Gradient / Spectrum | Glow & Particle Accent | Counter Tint |
| :--- | :--- | :--- | :--- | :--- |
| `neon-prism` | Neon Prizma | Cyan → Violet → Coral spectrum across rings | `#22D3EE` / `#F43F5E` | Soft cyan-white |
| `amber-forge` | Amber Ateş | Gold → Amber → Vermilion spectrum | `#F59E0B` / `#FF4D2E` | Warm amber |
| `arctic-ice` | Buzul | Ice White → Sky → Cobalt spectrum | `#38BDF8` / `#E0F2FE` | Cool ice |
| `solar-gold` | Altın | Champagne → Gold → Bronze spectrum | `#FACC15` / `#FB923C` | Warm gold |

---

## 4. Exact 4 Built-in Presets (`games/ring-escape/scenarios/*.json`)

1. `classic-escape.json` — **Klasik Kaçış**: `seed: 20260601`, `mode: 'escape'`, `bounceRule: 'classic'`, `melodyId: 'ode-to-joy'`, `timbre: 'marimba'`, `themeId: 'neon-prism'`, 1 ball, 10 alternating rings, `gapAngleDeg: 44`, `rotationSpeedDeg: 58`, `gravity: 540`, `shrinkRings: true`, `shrinkRatePxPerSec: 10`, `maxDurationSec: 55`.
2. `split-chaos.json` — **Çoğalan Kaos**: `seed: 20260602`, `mode: 'escape'`, `bounceRule: 'split'`, `melodyId: 'pentatonic'`, `timbre: 'bell'`, `themeId: 'arctic-ice'`, 1 starting ball, 12 accelerating rings, `gapAngleDeg: 42`, `rotationSpeedDeg: 52`, `gravity: 480`, `ballCollisions: true`, `maxBalls: 24`, `maxDurationSec: 60`.
3. `quad-race.json` — **4'lü Kaçış Yarışı**: `seed: 20260603`, `mode: 'race'`, `bounceRule: 'grow'`, `melodyId: 'canon-d'`, `timbre: 'marimba'`, `themeId: 'solar-gold'`, 4 racers with distinct vibrant colors, 8 alternating rings, `gapAngleDeg: 48`, `rotationSpeedDeg: 64`, `gravity: 500`, `ballCollisions: true`, `maxDurationSec: 60`.
4. `elimination-ring.json` — **Eleme Çemberi**: `seed: 20260604`, `mode: 'elimination'`, `bounceRule: 'turbo'`, `melodyId: 'fur-elise'`, `timbre: 'synth'`, `themeId: 'amber-forge'`, 6 racers, 2 counter-rotating rings with tight `gapAngleDeg: 30`, `rotationSpeedDeg: 78`, `gravity: 560`, `ballCollisions: true`, `shrinkRings: true`, `shrinkRatePxPerSec: 6`, `maxDurationSec: 65`.

---

## 5. Strict File Scope

### Create
- `games/ring-escape/AGENTS.md` (<80 lines; module layout, invariants, how to add a new melody/rule, verification command)
- `games/ring-escape/game.manifest.json`
- `games/ring-escape/index.html` (Minimal Arcade Stage tokens + layout matching `MASTER.md`)
- `games/ring-escape/scenarios/classic-escape.json`
- `games/ring-escape/scenarios/split-chaos.json`
- `games/ring-escape/scenarios/quad-race.json`
- `games/ring-escape/scenarios/elimination-ring.json`
- `games/ring-escape/src/sim/types.ts`
- `games/ring-escape/src/sim/rings.ts`
- `games/ring-escape/src/sim/physics.ts`
- `games/ring-escape/src/sim/scenario.ts`
- `games/ring-escape/src/sim/engine.ts`
- `games/ring-escape/src/sim/index.ts`
- `games/ring-escape/src/render/themes.ts`
- `games/ring-escape/src/render/assets.ts`
- `games/ring-escape/src/render/particles.ts`
- `games/ring-escape/src/render/renderer.ts`
- `games/ring-escape/src/audio/melodies.ts`
- `games/ring-escape/src/audio/soundMap.ts`
- `games/ring-escape/src/ui/storage.ts`
- `games/ring-escape/src/ui/controls.ts`
- `games/ring-escape/src/main.ts`
- `games/ring-escape/tests/determinism.test.ts`
- `games/ring-escape/tests/mechanics.test.ts`
- `games/ring-escape/tests/scenario-storage.test.ts`
- `games/ring-escape/tests/boundary.test.ts`

### Modify
- `packages/audio/src/synth.ts` (add `NoteTimbre`, `midiToFreq`, `playNote`, `playRingBreak`, and lazy `DynamicsCompressorNode` master guard)
- `packages/audio/src/index.ts` (re-export `NoteTimbre`, `midiToFreq`)
- `packages/audio/tests/synth.test.ts` (cover `midiToFreq`, `playNote`, `playRingBreak`, headless fallback, mute, and compressor routing)
- `docs/NOW.md` (Commit 7 handoff update only)
- Move `docs/plans/active/06-ring-escape.md` → `docs/plans/archive/06-ring-escape.md` (Commit 7 only)

### Do Not Touch
- `packages/core/*`
- `apps/hub/*`
- `games/weapon-ball/*`
- `games/block-breaker/*`
- `vite.config.ts`, `tsconfig.json`, `package.json`, `.githooks/*`

---

## 6. Exact Technical Contracts & Key Symbols

### Manifest (`games/ring-escape/game.manifest.json`)
```json
{
  "id": "ring-escape",
  "title": "Rotating Ring Escape",
  "description": "Dönen boşluklu halkalardan kaçış, nota tırmanışı ve eleme arenası — 3 mod, 4 çarpışma kuralı.",
  "engine": "custom-ts-canvas",
  "entry": "/games/ring-escape/index.html",
  "aspectRatio": "9:16",
  "tags": ["physics", "ring-escape", "melody", "9:16"],
  "version": "0.1.0",
  "supportsCustomization": true
}
```

### Core Simulation Exports (`games/ring-escape/src/sim/index.ts`)
- Constants: `STAGE_WIDTH = 1080`, `STAGE_HEIGHT = 1920`, `ARENA_CENTER_X = 540`, `ARENA_CENTER_Y = 940`, `MAX_OUTER_RADIUS = 456`, `MIN_INNER_RADIUS = 95`, `SIM_HZ = 120`.
- Types: `GameMode`, `BounceRule`, `RotationPattern`, `MelodyId`, `ThemeId`, `RacerConfig`, `RingRulesConfig`, `ScenarioConfig`, `RingEntity`, `BallEntity`, `RacerStats`, `SimPhase`, `MatchSummary`, `SimEvent`, `SimState`.
- Functions & Classes:
  - `buildRings`, `stepRings`, `normalizeAngle`, `isAngleInGap` (`rings.ts`)
  - `stepBallSubstepped`, `resolveBallToBallCollisions`, `computeGapChord` (`physics.ts`)
  - `cloneScenario`, `normalizeScenario` (`scenario.ts`)
  - `RingEscapeEngine` (`engine.ts`): `reset(scenario?)`, `step(dtSec)`, `stepTicks(count)`, `getState()`, `drainEvents()`, `allEvents()`, `getSummary()`.

### Viewport & HUD Contract (`1080×1920`)
- Top HUD safe zone: `y: 0..176` (compact remaining-rings / alive-racers strip + elapsed timer; zero developer jargon).
- Centered ring arena: `cx = 540`, `cy = 940`, outer ring radius `<= 456` (fits cleanly inside `x: 36..1044`, `y: 220..1680` with room for outward escape fall/shatter FX and a large subtle center counter behind the rings).
- Bottom UI dock safe zone: `y: 1790..1920`.

### Driver Hook & Hub Bridge (`src/main.ts`)
- `window.__RING_ESCAPE_DRIVER__`: `{ loadScenario, stepFrame, render, getState, getSummary, getEvents }`.
- `GameBridge` (`@games/core`): sends `READY` (`gameId: 'ring-escape'`), periodic `STATS_UPDATE`, and `MATCH_END`; handles `INIT_SCENARIO`, `PAUSE`, `RESUME`, `RESET`, `SET_SPEED`.

---

## 7. Atomic Commit Sequence

Execute sequentially. Run every commit's proof command before checking off `[x]` and committing via Conventional Commits.

- [x] **Commit 1:** `feat(audio): add compressor-guarded note and ring break synth helpers`
  - Work: Add `NoteTimbre = 'marimba' | 'bell' | 'synth'`, `midiToFreq`, `playNote`, `playRingBreak`, and lazy `DynamicsCompressorNode` master routing (with graceful fallback to `ctx.destination` when `createDynamicsCompressor` is absent) in `packages/audio/src/synth.ts`; re-export `NoteTimbre` and `midiToFreq` in `packages/audio/src/index.ts`; extend `packages/audio/tests/synth.test.ts` to cover `midiToFreq`, all 3 timbres, `playRingBreak`, headless safety, mute behavior, and compressor routing.
  - Proof: `npm run typecheck && npm test -- packages/audio`

- [x] **Commit 2:** `feat(ring-escape): scaffold manifest, AGENTS.md, types, and 4 presets`
  - Work: Create `games/ring-escape/game.manifest.json`, `games/ring-escape/AGENTS.md` (<80 lines), `games/ring-escape/index.html` (Minimal Arcade Stage tokens/styles matching `MASTER.md`), `games/ring-escape/src/sim/types.ts`, and all 4 preset JSON files (`classic-escape`, `split-chaos`, `quad-race`, `elimination-ring`).
  - Proof: `npm run validate:manifests && npm run typecheck`

- [x] **Commit 3:** `feat(ring-escape): implement 120hz substepped ring physics, modes, and engine`
  - Work: Implement `src/sim/rings.ts`, `src/sim/physics.ts`, `src/sim/scenario.ts`, `src/sim/engine.ts`, and `src/sim/index.ts` (120 Hz fixed-step, adaptive sub-stepping with synchronized ring angle advance, `prevDist` side-memory inner/outer arc reflection, rounded gap-lip Circle-Circle endpoint collision, tangential ring spin transfer, `escape` / `race` / `elimination` modes, `classic` / `grow` / `turbo` / `split` rules, `shrinkRings`, `oppositeGap`, `maxBalls` overflow surge, anti-stall floor + `maxDurationSec` tie-breaker).
  - Proof: `npm run typecheck`

- [x] **Commit 4:** `test(ring-escape): add determinism, mechanics, anti-tunneling, and boundary tests`
  - Work: Create `tests/determinism.test.ts`, `tests/mechanics.test.ts` (all 3 modes × 4 bounce rules, rounded gap-lip bounce, `2200 px/s` anti-tunneling test against thin rotating rings, `grow` gap-chord cap, `split` `maxBalls` + `swarm_boost`, all 4 presets terminate cleanly), `tests/scenario-storage.test.ts` (normalization & clamping; storage round-trip wired in Commit 6), and `tests/boundary.test.ts` (zero DOM/Canvas/Audio/`Math.random`/`Date.now`/`performance.now`, zero cross-game imports).
  - Proof: `npm test -- games/ring-escape`

- [x] **Commit 5:** `feat(ring-escape): implement 9:16 canvas renderer, shatter FX, trails, and avatars`
  - Work: Implement `src/render/themes.ts` (4 palettes), `src/render/assets.ts` (optional circular avatar cache + procedural emblem helper), `src/render/particles.ts` (`FxSystem` with ring arc shatter shards, shockwave pulses, motion trails, micro shake, reduced-motion guard), and `src/render/renderer.ts` (`1080×1920` stage, top HUD safe zone, subtle large center counter, multi-ring gradients & crisp rounded gap caps, ball trails, optional circular `avatarUrl` + `badge`/`ring` readout, victory banner).
  - Proof: `npm run typecheck && npm run build`

- [x] **Commit 6:** `feat(ring-escape): wire melodic sound map, 2-tab minimal UI, storage, and hub bridge`
  - Work: Implement `src/audio/melodies.ts` (5 public-domain / scale MIDI arrays) and `src/audio/soundMap.ts` (sequential note progression with `minNoteGapMs = 55ms` rattle guard + per-event cooldowns + `ring_break` chord), `src/ui/storage.ts` (`re_custom_scenarios_v1`, `blob:` stripping, JSON import/export) + expand `tests/scenario-storage.test.ts`, `src/ui/controls.ts` (bottom safe-dock + 2-tab Minimal Arcade Studio: `Toplar & Mod` + `Halkalar & Fizik` with `Detay` and collapsed `Gelişmiş Ayarlar`), and `src/main.ts` (`GameBridge` + `window.__RING_ESCAPE_DRIVER__` + live visual updates).
  - Proof: `npm run verify`

- [x] **Commit 7:** `docs(ring-escape): complete browser visual QA, archive plan 06, and refresh handoff`
  - Work: Run `npm run dev` and perform Browser Visual QA via browser subagent at both Desktop (`1440×900` inside `apps/hub`, confirming Weapon Ball, Block Breaker Race, and Rotating Ring Escape all appear and work cleanly) and Mobile (`390×844` standalone/iframe), checking all 4 presets (`classic-escape`, `split-chaos`, `quad-race`, `elimination-ring`), 2-tab Settings drawer, optional avatar `badge`/`ring`, and `0` console errors. Move `docs/plans/active/06-ring-escape.md` → `docs/plans/archive/06-ring-escape.md` and refresh `docs/NOW.md` (<60 lines) pointing to the next milestone.
  - Proof: `npm run verify` exit code `0` + Browser Visual QA screenshots verified with `0` console errors.

---

## 8. Pitfalls & Invariants Guardrails

- **High-Speed Ring Tunneling:** Never step fast `turbo` balls in a single tick. Always subdivide by `<= Math.max(3, Math.min(ball.radius * 0.4, ringThickness * 0.45))` and advance `ring.angle` synchronously on every substep.
- **Mid-Ring Trapping / Side Flipping:** Always decide inner vs. outer normal from `prevDist` (pre-substep radial distance relative to `ring.radius`), never from post-penetration position alone.
- **Unwinnable `grow` / Infinite Loops:** Cap `grow` radius at `activeGapChord * 0.44`, enforce minimum bounce speed + `rng` tangential nudge on near-radial hits, and terminate cleanly at `maxDurationSec`.
- **Rattle Racing & Audio Clipping:** Enforce `minNoteGapMs` (`55ms`) before advancing the melody index and route `@games/audio` through the lazy `DynamicsCompressorNode` limiter so `split` swarms never distort.
- **Headless Purity & Minimal Arcade Compliance:** Zero DOM/Canvas/Audio/`Math.random`/`Date.now` in `src/sim/` (`tests/boundary.test.ts`), zero raw hex in component CSS, zero emojis in UI controls, zero `transition: all`, and zero developer telemetry text (`120 Hz`, `SEED #`) on the main stage.

---

## 9. Fresh-Session Opener (Copy to Next Session)

> `docs/NOW.md` ve `docs/plans/active/06-ring-escape.md` dosyalarını oku. Sadece plandaki dosya kapsamı içinde kalarak Commit 1'den Commit 7'ye kadar atomik commit'lerle sırayla uygula; her commit öncesi kanıt komutlarını çalıştırıp checkbox'ları işaretle. `npm run verify` ve masaüstü (`1440×900` Hub) + mobil (`390×844`) görsel QA'yı 0 konsol hatasıyla tamamla, ardından Plan 06'yı `docs/plans/archive/06-ring-escape.md` altına taşıyıp `docs/NOW.md` handoff'unu güncelle.
