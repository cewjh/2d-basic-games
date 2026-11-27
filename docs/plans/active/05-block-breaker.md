# Plan 05: Block Breaker Race (`games/block-breaker`)

- **Status:** Active (Ready for Fresh-Session Execution)
- **Scope:** `games/block-breaker/` (new isolated game) + minor backwards-compatible synth additions in `packages/audio/` + final handoff docs (`docs/NOW.md`, archive plan)

---

## 1. Objective & Explicit Non-Goals

- **Goal:** Build **Block Breaker Race** (`games/block-breaker/`), a deterministic `120 Hz` 9:16 vertical viral block-breaking race game inspired by the Earclacks Block Breakers format:
  - 8 mechanically distinct core ball abilities + 2-ability **Fusion** system (`secondaryAbility` with split-circle visuals and merged names).
  - 3 course layout modes: **Sol / Sağ Paralel Kulvarlar (`lanes-vertical`)**, **Üst / Alt Klasik 1v1 (`lanes-stacked`)**, and **Ortak Kuyu Kaosu (`shared-pit`)**.
  - 4 block types (`normal`, `armored`, `bumper`, `ramp`), 4 built-in presets, and a Minimal Arcade 2-tab customization studio (`localStorage` + JSON import/export) conforming to `design-system/2d-basic-games/MASTER.md`.
  - Pitch-escalating procedural audio via `@games/audio`, optional circular `avatarUrl` personalization (`BallVisualConfig`), `GameBridge` Hub integration, `window.__BLOCK_BREAKER_DRIVER__`, and full determinism/mechanics/anti-tunneling/boundary tests.
- **Explicit Non-Goals (DO NOT DO in this plan):**
  - Do NOT add Matter.js, Rapier2D, Box2D, PixiJS, or any new npm packages.
  - Do NOT implement Playwright/FFmpeg video export (only expose the clean `window.__BLOCK_BREAKER_DRIVER__` frame-stepping hook).
  - Do NOT modify `games/weapon-ball/*`, `packages/core/*`, `apps/hub/*`, or `vite.config.ts`.
  - Do NOT add abilities beyond the locked 8 (`gravitron`, `orbital`, `drilly`, etc. are future follow-ups — document the extension steps in `games/block-breaker/AGENTS.md`).
  - Do NOT commit any copyrighted images/logos or media binaries.

---

## 2. Locked Decisions & Ruled-Out Alternatives

1. **Custom Pure-TS 120 Hz Solver + Adaptive Sub-stepping (Ruled Out: Matter.js / Rapier2D / Box2D):**
   - `Speedy` and fused balls reach high velocities where single-step physics tunnels through bricks. Every `1/120 s` tick subdivides ball movement into steps `<= Math.max(4, radius * 0.45)`, resolving Circle-AABB collisions on the **axis of least penetration** and Circle-Segment collisions for diagonal `ramp` blocks.
   - Guarantees 0 WASM overhead, exact seed determinism via `@games/core` `createRng` + `FixedStepClock`, and fast headless Node tests.
2. **All 3 Layout Modes Supported (`layoutMode`):**
   - `'lanes-vertical'`: 2–4 side-by-side vertical race columns (default for 1v1 and 4-racer presets; maximizes vertical drop distance on 9:16).
   - `'lanes-stacked'`: 2 stacked top-and-bottom rectangular arenas (classic Earclacks 1v1 layout). Valid strictly for `racers.length === 2`; `normalizeScenario` gracefully falls back to `'lanes-vertical'` if racer count is not 2.
   - `'shared-pit'`: 2–4 racers share one full-width tower with elastic ball-to-ball collisions enabled; first ball crossing the finish line wins.
3. **8 Core Abilities + 2-Ability Fusion (Locked Roster):**
   - `speedy`, `grower`, `duplicator`, `slammy`, `splodey`, `sticky`, `lazer`, `fibonacci`.
   - Any racer may specify `secondaryAbility?: BallAbilityId` (distinct from `primaryAbility`). Both ability rules run deterministically with balanced fusion coefficients; ball renders as a 50/50 split-color circle.
4. **Performance & Numerical Caps (Anti-Lag / Anti-NaN):**
   - `Duplicator` **Swarm Overflow:** `maxBallsPerLane` defaults to `24` (configurable `8..32` in Advanced Settings). When a duplication wave exceeds the cap, excess spawns convert into a `×1.5` `damageMultiplier` boost on existing balls of that racer (capped at `1_000_000`), emitting `swarm_overflow`.
   - `Fibonacci` damage caps cleanly at `MAX_BALL_DAMAGE = 1_000_000` (always finite integers, formatted as `1.2K` / `4.5M`).
   - Deterministic `maxDurationSec` (default `75s`, configurable `20..180s`) guarantees zero infinite matches: on timeout, winner is deepest progress `maxY / finishY`, tie-broken by highest total block damage, then lowest racer index.
5. **Backwards-Compatible `@games/audio` Enhancement:**
   - Add two small non-breaking methods to `packages/audio/src/synth.ts`: `playBlockHit(pitchScale?: number, intensity?: number)` and `playLaser(intensity?: number)` using click-free `exponentialRampToValueAtTime` envelopes and Node-safe fallback.
   - Add per-event cooldown throttling inside `games/block-breaker/src/audio/soundMap.ts` (`block_hit >= 28ms`, `block_break >= 40ms`, `laser_hit >= 75ms`) to prevent audio clipping during Duplicator/Lazer storms.
6. **Minimal Arcade UI & Optional Personalization (`MASTER.md`):**
   - Follow `design-system/2d-basic-games/MASTER.md` tokens (`--raw-carbon-*`, `--raw-signal-500`, Chakra Petch / Plus Jakarta Sans / JetBrains Mono, inline SVG icons only, no raw hex in component rules, no `transition: all`, `:focus-visible`, `prefers-reduced-motion`, clean Turkish player-facing copy with zero developer jargon on the main viewport).
   - 2-tab Settings Drawer (`Yarışçılar & Füzyon` + `Parkur & Kurallar`) with progressive disclosure (per-racer `Detay` for radius/avatar/badge + collapsed `<details>` `Gelişmiş Ayarlar` for Seed, Clone Cap, Time Limit, JSON Import/Export).
   - Default balls are 100% procedural; optional `avatarUrl` / runtime `ObjectURL` upload applies circular clip mask + `badge`/`ring` live stat readout (`BallVisualConfig` from `@games/core`). Strip `blob:` URLs before saving to `localStorage` or exporting JSON.

---

## 3. Exact 8-Ability & Fusion Specification

| ID | Turkish Label | Color | Core Mechanic | Scaling Rule (Bounce / Hit / Time) | Fusion Coefficient & Cap |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `speedy` | Hızlı | `#EF4444` | High-velocity ricochet & trail | `+42 px/s` speed on every wall/block bounce (fusion: `+30 px/s`) | Cap `course.maxBallSpeed` (default `2400 px/s`) |
| `grower` | Büyüyen | `#22C55E` | Expanding body & crush damage | `+1.4 px` radius & `+0.35` base damage per bounce (fusion: `+1.0 px`, `+0.25` dmg) | Max radius `Math.min(laneWidth * 0.28, 72)` |
| `duplicator` | Çoğalan | `#EC4899` | Periodic 2× ball swarm | Doubles active balls every `6.5s` (fusion: `7.5s`); spawns with slight deterministic angle spread | Cap `maxBallsPerLane` (default `24`); overflow converts to `×1.5` `damageMultiplier` |
| `slammy` | Çekiç | `#D97706` | Heavy permanent damage ramp | `+1` flat damage on every wall/block bounce (fusion: `+0.75`) + shockwave FX | Cap `MAX_BALL_DAMAGE` (`1_000_000`) |
| `splodey` | Bombacı | `#F97316` | Periodic AoE bombs | Drops gravity-affected bomb(s) every `2.6s` (fusion: `3.2s`); bounces increase bomb blast radius (`+6px`, cap `150px`) and every 5 bounces `+1` bomb per drop (cap `4`) | Bomb AoE damage `= Math.max(4, Math.round(ball.damage * 2.2))` |
| `sticky` | Yapışkan | `#06B6D4` | Block adhesion + rapid DoT | On block contact, sticks for `0.28s + level * 0.08s` (cap `1.1s`), ticking `10 hits/sec` (`ball.damage` per tick); `stickyLevel += 1` per block stick; releases immediately if block breaks so damage never wastes | Detach impulse pushes downward/angled into next block |
| `lazer` | Lazer | `#3B82F6` | Continuously rotating raycast beam | Rotates at `1.8 rad/s`; fires piercing-to-first-block laser pulse starting at `0.70s` interval, decreasing by `0.035s/sec` (floor `0.12s`, fusion floor `0.16s`); beam deals `Math.max(2, Math.round(ball.damage * 1.4))` | Exact raycast against live blocks within lane |
| `fibonacci` | Fibonacci | `#84CC16` | Exponential Fibonacci burst | Damage follows `1, 1, 2, 3, 5, 8, 13, 21...` advancing on every block hit (`next = fibPrev + fibCurr`); in Fusion advances every 2 block hits to keep pace balanced | Cap `MAX_BALL_DAMAGE` (`1_000_000`) |

- **Fusion Naming (`resolveFusionName`):**
  - Clean portmanteau prefixes/suffixes (e.g., `Speedy + Slammy -> Speedyslam`, `Duplicator + Splodey -> Duplisplode`, `Speedy + Fibonacci -> Speedonacci`, `Duplicator + Lazer -> Duplilazer`, `Sticky + Slammy -> Stickyslam`, `Grower + Speedy -> Speedygrow`), with deterministic fallback `${prefix}${suffix}` for every unordered pair of the 8 abilities.

---

## 4. Exact Block Types & Built-in Presets (`games/block-breaker/scenarios/`)

### Block Types (`BlockKind`)
- `normal`: Standard colored brick whose HP scales by layer depth (`baseHp`), displaying procedural crack lines at `<75%`, `<45%`, and `<20%` HP.
- `armored`: Metallic beveled barrier brick with higher HP (`2.5×–4×` normal), corner rivets, and heavy shatter burst when broken.
- `bumper`: High-elasticity neon block (`restitution = 1.18`, bonus speed kick) that takes damage normally while supercharging rebounds.
- `ramp`: Angled diagonal deflector block (`orientation: 'left' | 'right'`) inspired by Earclacks long-form arenas; deflects balls laterally via exact segment normal while still taking HP damage until shattered.

### 4 Built-in Scenarios (`games/block-breaker/scenarios/*.json`)
1. `1v1-classic.json` — **Klasik Düello** (`layoutMode: 'lanes-vertical'`, `seed: 20260501`): `Speedy` vs `Slammy`, 6 escalating layers (`12 → 24 → 48 → 90 → 160 → 260` HP, 1 armored barrier layer), ~30–45s viral pace.
2. `fusion-clash.json` — **Füzyon Çarpışması** (`layoutMode: 'lanes-stacked'`, `seed: 20260502`): `Speedyslam` (`speedy + slammy`) vs `Duplisplode` (`duplicator + splodey`), classic stacked top/bottom 1v1 layout, 7 dense layers including `armored` & `bumper` rows (`25 → 450` HP).
3. `quad-race-4.json` — **4'lü Büyük Yarış** (`layoutMode: 'lanes-vertical'`, `seed: 20260503`): `Grower` vs `Sticky` vs `Lazer` vs `Fibonacci`, 4 parallel lanes, 7 escalating layers (`15 → 600` HP) showcasing all distinct scaling curves.
4. `shared-pit-chaos.json` — **Ortak Kuyu Kaosu** (`layoutMode: 'shared-pit'`, `seed: 20260504`): 4 racers (`Speedy`, `Splodey`, `Duplicator`, `Slammy`) in one full-width tower with ball-to-ball collisions ON, alternating `ramp` deflectors, `bumper` pockets, and an `armored` gate before the checkered finish line.

---

## 5. Strict File Scope

### Create
- `games/block-breaker/AGENTS.md` (<80 lines; module layout, invariants, how to add a new ability, verification command)
- `games/block-breaker/game.manifest.json`
- `games/block-breaker/index.html` (Minimal Arcade Stage tokens + layout matching `MASTER.md`)
- `games/block-breaker/scenarios/1v1-classic.json`
- `games/block-breaker/scenarios/fusion-clash.json`
- `games/block-breaker/scenarios/quad-race-4.json`
- `games/block-breaker/scenarios/shared-pit-chaos.json`
- `games/block-breaker/src/sim/types.ts`
- `games/block-breaker/src/sim/abilities.ts`
- `games/block-breaker/src/sim/course.ts`
- `games/block-breaker/src/sim/physics.ts`
- `games/block-breaker/src/sim/scenario.ts`
- `games/block-breaker/src/sim/engine.ts`
- `games/block-breaker/src/sim/index.ts`
- `games/block-breaker/src/render/assets.ts`
- `games/block-breaker/src/render/particles.ts`
- `games/block-breaker/src/render/renderer.ts`
- `games/block-breaker/src/audio/soundMap.ts`
- `games/block-breaker/src/ui/storage.ts`
- `games/block-breaker/src/ui/controls.ts`
- `games/block-breaker/src/main.ts`
- `games/block-breaker/tests/determinism.test.ts`
- `games/block-breaker/tests/mechanics.test.ts`
- `games/block-breaker/tests/scenario-storage.test.ts`
- `games/block-breaker/tests/boundary.test.ts`

### Modify
- `packages/audio/src/synth.ts` (add `playBlockHit` and `playLaser` only)
- `packages/audio/tests/synth.test.ts` (cover the 2 new methods in headless & mocked `AudioContext`)
- `docs/NOW.md` (Commit 7 handoff update only)
- Move `docs/plans/active/05-block-breaker.md` → `docs/plans/archive/05-block-breaker.md` (Commit 7 only)

### Do Not Touch
- `packages/core/*`
- `apps/hub/*`
- `games/weapon-ball/*`
- `vite.config.ts`, `tsconfig.json`, `package.json`, `.githooks/*`

---

## 6. Exact Technical Contracts & Key Symbols

### Manifest (`games/block-breaker/game.manifest.json`)
```json
{
  "id": "block-breaker",
  "title": "Block Breaker Race",
  "description": "Yetenekli toplar ve füzyonlarla blok kırma yarışı — 8 yetenek, 3 parkur düzeni.",
  "engine": "custom-ts-canvas",
  "entry": "/games/block-breaker/index.html",
  "aspectRatio": "9:16",
  "tags": ["race", "physics", "block-breaker", "9:16"],
  "version": "0.1.0",
  "supportsCustomization": true
}
```

### Core Simulation Exports (`games/block-breaker/src/sim/index.ts`)
- Constants: `STAGE_WIDTH = 1080`, `STAGE_HEIGHT = 1920`, `SIM_HZ = 120`, `MAX_BALL_DAMAGE = 1_000_000`.
- Types: `BallAbilityId`, `LayoutMode`, `BlockKind`, `RampOrientation`, `RacerConfig`, `LayerSpec`, `CourseConfig`, `ScenarioConfig`, `LaneBounds`, `BlockEntity`, `BallEntity`, `BombProjectile`, `LaserBeamState`, `LaneState`, `SimPhase`, `RacerStats`, `RaceSummary`, `SimEvent`, `SimState`.
- Functions & Classes:
  - `ABILITY_SPECS`, `ABILITY_IDS`, `resolveFusionName`, `hasAbility` (`abilities.ts`)
  - `computeLaneLayouts`, `generateLaneBlocks` (`course.ts`)
  - `stepBallSubstepped`, `resolveBallToBallCollisions`, `raycastBlocks` (`physics.ts`)
  - `cloneScenario`, `normalizeScenario` (`scenario.ts`)
  - `BlockBreakerEngine` (`engine.ts`): `reset(scenario?)`, `step(dtSec)`, `stepTicks(count)`, `getState()`, `drainEvents()`, `allEvents()`, `getSummary()`.

### Viewport & Camera Contract (`src/sim/course.ts` + `src/render/renderer.ts`)
- Logical canvas: `1080×1920`.
- Top HUD safe zone: `y: 0..176` (compact racer progress strip + elapsed timer; zero developer jargon).
- Active race viewport: `x: 36..1044` (`width = 1008`), `y: 184..1768` (`height = 1584`).
- Bottom UI dock safe zone: `y: 1790..1920`.
- Per-lane vertical camera offset (`cameraY`): smoothly tracks the deepest active ball in each lane clamped to `[0, Math.max(0, lane.worldHeight - lane.viewportHeight)]`, while short courses (`worldHeight <= viewportHeight`) remain completely static and fully visible.

### Driver Hook & Hub Bridge (`src/main.ts`)
- `window.__BLOCK_BREAKER_DRIVER__`: `{ loadScenario, stepFrame, render, getState, getSummary, getEvents }`.
- `GameBridge` (`@games/core`): sends `READY` (`gameId: 'block-breaker'`), periodic `STATS_UPDATE`, and `MATCH_END`; handles `INIT_SCENARIO`, `PAUSE`, `RESUME`, `RESET`, `SET_SPEED`.

---

## 7. Atomic Commit Sequence

Execute sequentially. Run every commit's proof command before checking off `[x]` and committing via Conventional Commits.

- [x] **Commit 1:** `feat(audio): add pitch-scaled block hit and laser synth helpers`
  - Work: Add `playBlockHit(pitchScale = 1.0, intensity = 0.7)` and `playLaser(intensity = 0.6)` to `packages/audio/src/synth.ts`; extend `packages/audio/tests/synth.test.ts` to cover headless safety, exponential envelopes, and mute behavior.
  - Proof: `npm run typecheck && npm test -- packages/audio`

- [x] **Commit 2:** `feat(block-breaker): scaffold manifest, AGENTS.md, types, and 4 race presets`
  - Work: Create `games/block-breaker/game.manifest.json`, `games/block-breaker/AGENTS.md` (<80 lines), `games/block-breaker/index.html` (Minimal Arcade tokens/styles), `games/block-breaker/src/sim/types.ts`, and all 4 scenario JSON files (`1v1-classic`, `fusion-clash`, `quad-race-4`, `shared-pit-chaos`).
  - Proof: `npm run validate:manifests && npm run typecheck`

- [ ] **Commit 3:** `feat(block-breaker): implement 120hz substepped physics, 8 abilities, fusion, and race engine`
  - Work: Implement `src/sim/abilities.ts`, `src/sim/course.ts`, `src/sim/physics.ts`, `src/sim/scenario.ts`, `src/sim/engine.ts`, `src/sim/index.ts` (120 Hz fixed-step, adaptive sub-stepping, Circle-AABB least-penetration, `ramp` segment deflection, `shared-pit` ball-to-ball collision, all 8 abilities + 2-ability Fusion, Duplicator swarm overflow cap, Fibonacci damage cap, finish detection + `maxDurationSec` tie-breaker).
  - Proof: `npm run typecheck`

- [ ] **Commit 4:** `test(block-breaker): add determinism, mechanics, anti-tunneling, and boundary tests`
  - Work: Create `tests/determinism.test.ts`, `tests/mechanics.test.ts` (all 8 abilities, Fusion dual-scaling, Duplicator cap + `swarm_overflow`, `3500 px/s` anti-tunneling corner & thin-brick test, all 3 layouts + 4 presets finish with no hang), `tests/scenario-storage.test.ts` (normalization, `lanes-stacked` fallback, `storage.ts` round-trip wired in Commit 6 or tested alongside `scenario.ts`), and `tests/boundary.test.ts` (zero DOM/Canvas/Audio/`Math.random`/`Date.now`/`performance.now`, zero cross-game imports).
  - Proof: `npm test -- games/block-breaker`

- [ ] **Commit 5:** `feat(block-breaker): implement 9:16 canvas renderer, camera, juice, and avatar support`
  - Work: Implement `src/render/assets.ts` (optional circular avatar cache + procedural emblem helper), `src/render/particles.ts` (`FxSystem` with brick shards, explosion rings, laser traces, floating compact numbers, micro shake, reduced-motion guard), `src/render/renderer.ts` (top progress HUD, `lanes-vertical` / `lanes-stacked` / `shared-pit` viewports with clipping + smooth camera, cracked/armored/bumper/ramp bricks, split-circle Fusion balls, rotating laser beam, bombs, checkered finish line, victory banner).
  - Proof: `npm run typecheck && npm run build`

- [ ] **Commit 6:** `feat(block-breaker): wire procedural sound map, 2-tab minimal UI, storage, and hub bridge`
  - Work: Implement `src/audio/soundMap.ts` (depth/combo pitch escalation + per-event throttle), `src/ui/storage.ts` (`bb_custom_scenarios_v1`, `blob:` stripping, JSON import/export) + expand `tests/scenario-storage.test.ts`, `src/ui/controls.ts` (bottom safe-dock + 2-tab Minimal Arcade Studio: `Yarışçılar & Füzyon` + `Parkur & Kurallar` with `Detay` and closed `Gelişmiş Ayarlar`), and `src/main.ts` (`GameBridge` + `window.__BLOCK_BREAKER_DRIVER__` + live visual updates).
  - Proof: `npm run verify`

- [ ] **Commit 7:** `docs(block-breaker): complete browser visual QA, archive plan 05, and refresh handoff`
  - Work: Run `npm run dev` and perform Browser Visual QA via browser subagent at both Desktop (`1440×900` inside `apps/hub`, confirming both Weapon Ball & Block Breaker appear and Hub search/tag filter activates cleanly) and Mobile (`390×844` standalone/iframe), checking all 4 presets (`1v1-classic`, `fusion-clash` stacked layout, `quad-race-4`, `shared-pit-chaos`), 2-tab Settings drawer, Fusion creation, optional avatar badge/ring, and `0` console errors. Move `docs/plans/active/05-block-breaker.md` → `docs/plans/archive/05-block-breaker.md` and refresh `docs/NOW.md` (<60 lines) pointing to `06-ring-escape`.
  - Proof: `npm run verify` exit code `0` + Browser Visual QA screenshots verified with `0` console errors.

---

## 8. Pitfalls & Invariants Guardrails

- **Tunneling at High Speed:** Never step a fast `Speedy` ball in one chunk. Always subdivide by `Math.max(4, ball.radius * 0.45)` and resolve collisions against candidate grid cells on the axis of smaller penetration.
- **Horizontal / Vertical Bounce Lock:** If `Math.abs(ball.vy) < minVerticalSpeed` or `Math.abs(ball.vx) < minHorizontalSpeed` after a bounce, inject a tiny deterministic nudge using `rng` (never `Math.random()`) so balls never loop horizontally forever.
- **Duplicator Clone Explosion:** Enforce `maxBallsPerLane` strictly before pushing new clones; convert overflow waves into `damageMultiplier *= 1.5` so sim CPU and render draw calls stay bounded.
- **Audio Clipping:** Throttle `block_hit` / `block_break` / `laser_hit` in `soundMap.ts` by minimum ms gap; never spawn hundreds of simultaneous oscillators on a single tick.
- **Headless Purity:** Zero DOM/Canvas/Audio/`Math.random`/`Date.now` in `src/sim/` (`tests/boundary.test.ts` enforces this automatically).
- **Minimal Arcade Compliance (`MASTER.md`):** Zero raw hex values in component CSS rules, zero emojis in UI controls, zero `transition: all`, zero developer telemetry text (`120 Hz`, `SEED #`) on the main stage.

---

## 9. Fresh-Session Opener (Copy to Next Session)

> `docs/NOW.md` ve `docs/plans/active/05-block-breaker.md` dosyalarını oku. Sadece plandaki dosya kapsamı içinde kalarak Commit 1'den Commit 7'ye kadar atomik commit'lerle sırayla uygula; her commit öncesi kanıt komutlarını çalıştırıp checkbox'ları işaretle. `npm run verify` ve masaüstü (`1440×900` Hub) + mobil (`390×844`) görsel QA'yı 0 konsol hatasıyla tamamla, ardından Plan 05'i `docs/plans/archive/05-block-breaker.md` altına taşıyıp `docs/NOW.md` handoff'unu güncelle.
