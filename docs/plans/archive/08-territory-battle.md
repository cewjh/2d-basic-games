# Plan 08: Territory Battle (`games/territory-battle`)

- **Status:** Completed & Archived (2026-12-01)
- **Scope:** `games/territory-battle/` (100% isolated new game) + final handoff docs (`docs/NOW.md`, archive plan)

---

## 1. Objective & Explicit Non-Goals

- **Goal:** Build **Territory Battle** (`games/territory-battle/`), a deterministic `120 Hz` `9:16` (`1080×1920`) vertical territory conquest game unifying 3 viral formats on a single shared `Uint8Array` grid core:
  - `pong-wars` (**Bölge Savaşı**): `2–4` teams with frontier-bouncing balls that stay within their own territory and flip enemy/neutral cells on contact, arena power-ups (`bomb`, `split`, `pierce`, `giant`), optional Capital Cores (`capitalCores`), and optional `underdogBoost`.
  - `cannon-wheel` (**Çark Topçusu — Multiply or Release**): `2–4` teams, corner sweeping turrets + Capital Cores + dedicated per-team deterministic Spinning Multiplier Wheels (`×2`, `+3`, `ATEŞ`, `BOMBA`) docked cleanly above and below the square arena (`2` top + `2` bottom for 4 teams; `1` top-center + `1` bottom-center for 2 teams), automatic Heavy Shell condensation (`maxProjectiles <= 160`, `storedAmmo` capped at `2048`), and anti-hoard forced release after 4 consecutive multiplier hits or `storedAmmo >= 512`.
  - `rps-arena` (**Taş-Kağıt-Makas Arenası**): `3` cyclic factions (`1: Taş > 3: Makas > 2: Kağıt > 1: Taş`), `30–120` units steered via O(N) `SpatialHashGrid` (chase nearest prey, flee nearest predator, separation + wall avoidance), `conversion` or `elimination` contact rule, live territory painting underneath moving units, and automatic Endgame Surge (`+22%` chase speed boost when only 2 factions remain).
  - 4 built-in presets (`classic-pong-wars`, `quad-cannon-wheel`, `rps-showdown`, `underdog-comeback`), 4 visual themes (`arcade-clash`, `neon-grid`, `imperial-gold`, `arctic-front`), optional procedural Countryball-style expressive eyes (`showEyes`), procedural vector emblems, and optional circular `avatarUrl` + `badge`/`ring` (`BallVisualConfig` from `@games/core`).
  - Minimal Arcade 2-tab Studio (`Takımlar & Mod` + `Harita & Kurallar`, `tb_custom_scenarios_v1` `localStorage` + JSON import/export) conforming strictly to `design-system/2d-basic-games/MASTER.md`, `GameBridge` Hub integration, `window.__TERRITORY_BATTLE_DRIVER__`, and full determinism/mechanics/anti-tunneling/storage/boundary tests.
- **Explicit Non-Goals (DO NOT DO in this plan):**
  - Do NOT add PixiJS, Phaser, Matter.js, Rapier2D, Box2D, WebGL shaders, or any new npm packages.
  - Do NOT modify `packages/core/*`, `packages/audio/*`, `apps/hub/*`, `games/weapon-ball/*`, `games/block-breaker/*`, `games/ring-escape/*`, `vite.config.ts`, `tsconfig.json`, `package.json`, or `.githooks/*` (existing `@games/core` and `@games/audio` already provide every required primitive including `DynamicsCompressorNode`, `playWheelTick`, `playBlockHit`, `playExplosion`, `playPickup`, `playNote`, and `playWin`).
  - Do NOT implement custom music uploads or Playwright/FFmpeg video export (only expose `window.__TERRITORY_BATTLE_DRIVER__`).
  - Do NOT commit copyrighted country flags, club logos, images, audio, or video binaries.

---

## 2. Locked Decisions & Ruled-Out Alternatives

1. **Pure-TS `120 Hz` Flat `Uint8Array` Grid + Adaptive-Substep Collision + `SpatialHashGrid` (Ruled Out: Matter.js / Rapier2D / Phaser 4 / PixiJS v8):**
   - `src/sim/` must remain 100% pure TypeScript running identically in Node (`vitest`) and browser at `SIM_HZ = 120` via `@games/core` `createRng` + `FixedStepClock`.
   - Grid cells live in a flat `Uint8Array(gridSize * gridSize)` (`0 = neutral`, `1..4 = team index`, `255 = wall/obstacle`).
   - `SpatialHashGrid` keeps `rps-arena` steering/combat and `cannon-wheel` projectile-projectile/core interactions O(N) with zero allocations on steady-state ticks.
2. **Hybrid Dirty-Tile Offscreen Canvas 2D Renderer (Ruled Out: Full-Grid Redraw or WebGL Texture Upload):**
   - `TerritoryBattleRenderer` maintains its own `renderedCells: Uint8Array` mirror (`<= 2304` bytes for `48×48`) and an offscreen `gridCanvas` (`960×960`).
   - On each `render()`, it diffs `state.grid.cells` against `renderedCells`, repaints ONLY changed cells plus their 4-neighbor frontier border highlights onto `gridCanvas`, sets `flipTimer[idx] = 0.18` (180 ms capture flash), and blits `gridCanvas` to the main `1080×1920` canvas in a single `drawImage` call (`< 0.5 ms/frame`).
   - Comparing against `renderedCells` eliminates any dirty-queue desync on `reset()`, `loadScenario()`, or `stepFrame()`.
3. **Integer-Divisible Grid Sizes (`24 | 32 | 40 | 48`) on Fixed `960×960` Square Arena:**
   - Arena occupies `ARENA_X = 60`, `ARENA_Y = 400`, `ARENA_SIZE = 960` inside `1080×1920`.
   - Every valid `GridSize` divides `960` evenly (`cellSize` = `40`, `30`, `24`, or `20 px`), eliminating sub-pixel grid seam artifacts.
4. **Adaptive Substepping & Anti-Axis-Lock Reflection:**
   - Fast balls (`giant` / `underdogBoost`) and projectiles subdivide every `1/120 s` step so `subStepDist <= Math.min(radius * 0.45, cellSize * 0.45)` — completely preventing cell tunneling.
   - After reflection, if `|vx| < 0.14 * speed` or `|vy| < 0.14 * speed`, apply a small deterministic `rng`-seeded tangential nudge and re-normalize to target speed so balls never get trapped in infinite vertical/horizontal loops.
5. **`cannon-wheel` Entity Cap, Heavy Shell Condensation & Anti-Hoard Release:**
   - `MAX_PROJECTILES = 160`, `MAX_BALLS = 24`, and `storedAmmo` per team is capped at `2048`.
   - When a salvo releases large `storedAmmo`, excess shots condense deterministically into Heavy Shells (`power: 1..16`, larger radius & splash/pierce radius) so active projectiles stay `<= MAX_PROJECTILES` while preserving full comeback impact.
   - If a wheel lands on multiplier sectors 4 consecutive times or reaches `storedAmmo >= 512`, the next wheel outcome automatically forces a `release` salvo to prevent infinite hoarding.
6. **Audio Rate-Limiting via `@games/audio` Compressor-Guarded Synth:**
   - `src/audio/soundMap.ts` enforces per-event cooldowns (`tile_capture >= 32ms`, `wheel_tick >= 24ms`, `unit_convert >= 35ms`, `core_hit >= 50ms`, max `4` voices per batch) and maps captures onto a crisp ascending pentatonic scale via `playNote` / `playBlockHit`, wheel slices via `playWheelTick`, blasts via `playExplosion`, pickups via `playPickup`, and victory via `playWin`.
7. **Minimal Arcade UI (`MASTER.md`) & Optional Personalization:**
   - Strictly follows `design-system/2d-basic-games/MASTER.md` (`--raw-carbon-*`, `--raw-signal-500`, Chakra Petch / Plus Jakarta Sans / JetBrains Mono, inline SVG icons only, no raw hex in component CSS, no `transition: all`, `:focus-visible`, `prefers-reduced-motion`, clean Turkish player-facing UI with zero developer jargon on the viewport).
   - 2-tab Studio (`Takımlar & Mod` + `Harita & Kurallar`) with per-team `Detay` (color, emblem, optional `avatarUrl` upload, `badge`/`ring` HP/share readout, `showEyes`) and collapsed `<details>` `Gelişmiş Ayarlar` (Seed, Grid Size, Time Limit, Domination %, JSON Import/Export).
   - Ephemeral `blob:` URLs are stripped before saving to `localStorage` (`tb_custom_scenarios_v1`) or exporting JSON.

---

## 3. Exact Mechanics, Layouts, Modes & Themes Specification

### Game Modes (`TerritoryMode`)

| Mode | Turkish Label | Teams | Core Mechanics | Win Condition & Tie-Breaker |
| :--- | :--- | :--- | :--- | :--- |
| `pong-wars` | Bölge Savaşı | `2–4` | Balls bounce inside own territory, flip enemy/neutral cells on contact; optional arena power-ups, optional Capital Cores, optional Underdog speed boost | First to `dominationPct` (`70..100%`), last Capital Core standing, or highest territory share at `maxDurationSec` |
| `cannon-wheel` | Çark Topçusu | `2–4` | Dedicated per-team Spinning Multiplier Wheel (`×2`, `+3`, `ATEŞ`, `BOMBA`) feeds corner sweeping turrets; Heavy Shell condensation (`power: 1..16`); Capital Cores protect base | Last Capital Core standing, `dominationPct` reached, or highest territory share at `maxDurationSec` |
| `rps-arena` | Taş-Kağıt-Makas | `3` (fixed) | `30–120` units (`Taş > Makas > Kağıt > Taş`) chase nearest prey & flee nearest predator via `SpatialHashGrid`, paint cells underneath; `conversion` or `elimination`; Endgame Surge (`+22%`) at 2 factions | Only 1 active faction remaining, or highest unit count (then territory count) at `maxDurationSec` |

### Map Layouts (`MapLayout`) & Grid Constants

- `GridSize`: `24 | 32 | 40 | 48` (default `32`; `cellSize = 960 / gridSize`).
- `MapLayout`:
  - `'split'`: 2-team 50/50 vertical/horizontal split (or equal bands for 3–4 teams).
  - `'quadrants'`: 4 symmetric corner territories (or diagonal quadrants for 2 teams).
  - `'asymmetric'`: Underdog setup — Team 1 starts with ~`12%` corner stronghold, remaining area owned by opponents.
  - `'pillars'`: Neutral or split ground with 4 symmetric indestructible `CELL_WALL` (`255`) tactical pillars.
  - `'cross-walls'`: 4-quadrant arena separated by central cross-shaped `CELL_WALL` gates with passable flank corridors.

### Power-Ups (`PowerupKind`, used in `pong-wars` & `cannon-wheel` bombs)

| Kind | Turkish Label | Effect & Caps |
| :--- | :--- | :--- |
| `bomb` | Bomba | Captures circular burst (`radius = 3.2` cells, ignoring neutral/enemy ownership) + shockwave particles |
| `split` | Çoğalma | Spawns 1 extra team ball at `±18°` up to `MAX_BALLS = 24` total (`overflow` triggers `+15%` speed surge) |
| `pierce` | Delici | `5.0 s` duration: ball cuts straight through enemy cells without bouncing (reflects only on arena/wall bounds) |
| `giant` | Dev Top | `6.0 s` duration: `1.8×` ball radius, painting a wider swath of adjacent frontier cells on impact |

### Cannon Wheel Sectors & Dock Geometry (`cannon-wheel`)

- Each team has a `WheelEntity` with 6 deterministic sectors: `['x2', 'release', 'add3', 'x2', 'release', 'bomb']`.
- Wheel rotates continuously at `wheelSpeedDeg` (`120..420 °/s`); every fixed `1.65 s` spin cycle (staggered slightly per team via deterministic phase offset) resolves the sector under the top pointer (`angle` mapped into 6 sectors):
  - `'x2'`: `storedAmmo = Math.min(2048, storedAmmo * 2)` (increments `consecutiveMultipliers`).
  - `'add3'`: `storedAmmo = Math.min(2048, storedAmmo + 3)` (increments `consecutiveMultipliers`).
  - `'bomb'`: immediately fires a high-`power` (`4`) explosive shell from turret + resets `consecutiveMultipliers = 0`.
  - `'release'` (or forced when `consecutiveMultipliers >= 4` or `storedAmmo >= 512`): drains `storedAmmo` in staggered turret bursts (`fireInterval = 0.045 s`), condensing overflow into `power: 1..16` Heavy Shells when active team projectiles or queued bursts would exceed safe limits (`MAX_PROJECTILES = 160` global).
- **9:16 Dock Placement:**
  - `4` teams: Teams `1` & `2` dock in top strip (`y = 288`, `x = 280` and `x = 800`); Teams `3` & `4` dock in bottom strip (`y = 1472`, `x = 280` and `x = 800`).
  - `2` teams: Team `1` top-center (`x = 540, y = 288`), Team `2` bottom-center (`x = 540, y = 1472`).
  - `3` teams: Teams `1` & `2` top (`x = 280, 800, y = 288`), Team `3` bottom-center (`x = 540, y = 1472`).

### RPS Rules (`RpsRule`) & Procedural Emblems (`EmblemId`)

- `RpsRule`: `'conversion'` (loser switches `teamId` to winner's faction and flashes) | `'elimination'` (loser is removed from `rpsUnits`).
- Cyclic dominance for `rps-arena`: Team `1` (`Taş` / `'rock'`) beats Team `3` (`Makas` / `'scissors'`), Team `3` beats Team `2` (`Kağıt` / `'paper'`), Team `2` beats Team `1`.
- `EmblemId`: `'none' | 'crown' | 'star' | 'shield' | 'bolt' | 'rock' | 'paper' | 'scissors'`.
- `showEyes: boolean`: Renders procedural Countryball-style expressive eyes on balls/units (confident angled brows when leading, determined/angry brows when under `25%` territory or low core HP).

### Visual Themes (`src/render/themes.ts`)

| Theme ID | Turkish Label | Stage Background | Arena Wall / Border | Territory Cell Style & Accent |
| :--- | :--- | :--- | :--- | :--- |
| `arcade-clash` | Arcade Çarpışma | `#0D0E11` → `#151822` | `#2E3342` / `#3B4254` | Crisp high-saturation matte tiles + bright frontier edge (`#FF4D2E`, `#38BDF8`, `#FACC15`, `#10B981`) |
| `neon-grid` | Neon Izgara | `#090B12` → `#11162B` | `#22D3EE` / `#312E81` | Deep dark tiles with luminous neon borders & glowing trails |
| `imperial-gold` | İmparatorluk | `#100E0C` → `#1D1813` | `#D97706` / `#453827` | Rich regal territory shading + warm gold core & frontier trim |
| `arctic-front` | Kuzey Cephesi | `#0B1118` → `#13202E` | `#7DD3FC` / `#2A3E52` | Frosted slate tiles + crisp ice-blue highlights & clean contrast |

---

## 4. Exact 4 Built-in Presets (`games/territory-battle/scenarios/*.json`)

1. `classic-pong-wars.json` — **Klasik Bölge Savaşı**: `seed: 20260801`, `mode: 'pong-wars'`, `gridSize: 32`, `mapLayout: 'split'`, 2 teams (`Kızıl` `#FF4D2E` + `Buzul` `#38BDF8`), `ballsPerTeam: 2`, `ballSpeed: 540`, `powerupsEnabled: true`, `powerupIntervalSec: 5`, `capitalCores: false`, `underdogBoost: false`, `showEyes: true`, `dominationPct: 85`, `maxDurationSec: 65`, `themeId: 'arcade-clash'`.
2. `quad-cannon-wheel.json` — **4'lü Çark Topçusu**: `seed: 20260802`, `mode: 'cannon-wheel'`, `gridSize: 40`, `mapLayout: 'quadrants'`, 4 teams (`#FF4D2E`, `#38BDF8`, `#FACC15`, `#10B981`), `ballSpeed: 640`, `capitalCores: true`, `coreHp: 24`, `wheelSpeedDeg: 280`, `powerupsEnabled: true`, `showEyes: true`, `dominationPct: 80`, `maxDurationSec: 75`, `themeId: 'imperial-gold'`.
3. `rps-showdown.json` — **Taş-Kağıt-Makas Arenası**: `seed: 20260803`, `mode: 'rps-arena'`, `gridSize: 32`, `mapLayout: 'pillars'`, 3 factions (`Taş` `rock`, `Kağıt` `paper`, `Makas` `scissors`), `unitsPerTeam: 24` (`72` units total), `rpsRule: 'conversion'`, `unitSpeed: 230`, `showEyes: false`, `dominationPct: 95`, `maxDurationSec: 70`, `themeId: 'neon-grid'`.
4. `underdog-comeback.json` — **%12 Geri Dönüş**: `seed: 20260804`, `mode: 'pong-wars'`, `gridSize: 32`, `mapLayout: 'asymmetric'`, 2 teams (`Kızıl` starting at ~`12%` vs `Mavi` `#38BDF8`), `ballsPerTeam: 2`, `ballSpeed: 560`, `powerupsEnabled: true`, `powerupIntervalSec: 4.5`, `underdogBoost: true`, `showEyes: true`, `capitalCores: false`, `dominationPct: 85`, `maxDurationSec: 65`, `themeId: 'arctic-front'`.

---

## 5. Strict File Scope

### Create
- `games/territory-battle/AGENTS.md` (<80 lines; module layout, invariants, how to add a mode/preset/theme, verification command)
- `games/territory-battle/game.manifest.json`
- `games/territory-battle/index.html` (Minimal Arcade Stage tokens + layout matching `MASTER.md`)
- `games/territory-battle/scenarios/classic-pong-wars.json`
- `games/territory-battle/scenarios/quad-cannon-wheel.json`
- `games/territory-battle/scenarios/rps-showdown.json`
- `games/territory-battle/scenarios/underdog-comeback.json`
- `games/territory-battle/src/sim/types.ts`
- `games/territory-battle/src/sim/grid.ts`
- `games/territory-battle/src/sim/spatialHash.ts`
- `games/territory-battle/src/sim/physics.ts`
- `games/territory-battle/src/sim/scenario.ts`
- `games/territory-battle/src/sim/engine.ts`
- `games/territory-battle/src/sim/index.ts`
- `games/territory-battle/src/render/themes.ts`
- `games/territory-battle/src/render/assets.ts`
- `games/territory-battle/src/render/particles.ts`
- `games/territory-battle/src/render/wheels.ts`
- `games/territory-battle/src/render/renderer.ts`
- `games/territory-battle/src/audio/soundMap.ts`
- `games/territory-battle/src/ui/storage.ts`
- `games/territory-battle/src/ui/controls.ts`
- `games/territory-battle/src/main.ts`
- `games/territory-battle/tests/determinism.test.ts`
- `games/territory-battle/tests/mechanics.test.ts`
- `games/territory-battle/tests/scenario-storage.test.ts`
- `games/territory-battle/tests/boundary.test.ts`

### Modify
- `docs/NOW.md` (Commit 6 handoff update only)
- Move `docs/plans/active/08-territory-battle.md` → `docs/plans/archive/08-territory-battle.md` (Commit 6 only)

### Do Not Touch
- `packages/core/*`
- `packages/audio/*`
- `apps/hub/*`
- `games/weapon-ball/*`
- `games/block-breaker/*`
- `games/ring-escape/*`
- `vite.config.ts`, `tsconfig.json`, `package.json`, `.githooks/*`

---

## 6. Exact Technical Contracts & Key Symbols

### Manifest (`games/territory-battle/game.manifest.json`)
```json
{
  "id": "territory-battle",
  "title": "Territory Battle",
  "description": "Bölge savaşı, çarpan çarklı topçu düellosu ve Taş-Kağıt-Makas arenası — 3 mod, 4 tema.",
  "engine": "custom-ts-canvas",
  "entry": "/games/territory-battle/index.html",
  "aspectRatio": "9:16",
  "tags": ["physics", "territory", "cannon-wheel", "rps", "9:16"],
  "version": "0.1.0",
  "supportsCustomization": true
}
```

### Core Simulation Exports (`games/territory-battle/src/sim/index.ts`)
- Constants:
  - `STAGE_WIDTH = 1080`, `STAGE_HEIGHT = 1920`
  - `ARENA_X = 60`, `ARENA_Y = 400`, `ARENA_SIZE = 960`
  - `SIM_HZ = 120`, `CELL_NEUTRAL = 0`, `CELL_WALL = 255`
  - `MAX_BALLS = 24`, `MAX_PROJECTILES = 160`
- Types:
  - `TerritoryMode`, `GridSize`, `MapLayout`, `PowerupKind`, `WheelSector`, `RpsRule`, `EmblemId`, `ThemeId`
  - `TeamConfig` (extends `BallVisualConfig` fields + `emblem: EmblemId`)
  - `TerritoryRulesConfig`, `ScenarioConfig`, `TerritoryGridState`
  - `BallEntity`, `ProjectileEntity`, `CoreEntity`, `TurretEntity`, `WheelEntity`, `PowerupEntity`, `RpsUnitEntity`
  - `TeamStats`, `SimPhase`, `MatchSummary`, `SimEvent`, `SimState`
- Functions & Classes:
  - `createGrid`, `setCell`, `captureRadius`, `countTeamCells` (`grid.ts`)
  - `SpatialHashGrid` (`spatialHash.ts`)
  - `stepBallOnGrid`, `stepProjectileOnGrid`, `stepRpsUnits` (`physics.ts`)
  - `cloneScenario`, `normalizeScenario` (`scenario.ts`)
  - `TerritoryBattleEngine` (`engine.ts`): `reset(scenario?)`, `step(dtSec)`, `stepTicks(count)`, `getState()`, `drainEvents()`, `allEvents()`, `getSummary()`.

### Viewport & Safe-Zone Contract (`1080×1920`)
- Top HUD safe zone: `y: 0..176` (live multi-team territory domination bar with team % + elapsed timer; zero developer jargon).
- Top Wheel / Team Dock: `y: 196..380` (Spinning Multiplier Wheels in `cannon-wheel`, or team summary badges in `pong-wars` / `rps-arena`).
- Square Arena: `x: 60..1020`, `y: 400..1360` (`960×960`).
- Bottom Wheel / Team Dock: `y: 1380..1564`.
- Bottom UI Dock safe zone: `y: 1790..1920` (outside canvas overlay dock; compact preset bar + Studio trigger).

### Driver Hook & Hub Bridge (`src/main.ts`)
- `window.__TERRITORY_BATTLE_DRIVER__`: `{ loadScenario, stepFrame, render, getState, getSummary, getEvents }`.
- `GameBridge` (`@games/core`): sends `READY` (`gameId: 'territory-battle'`), periodic `STATS_UPDATE`, and `MATCH_END`; handles `INIT_SCENARIO`, `PAUSE`, `RESUME`, `RESET`, `SET_SPEED`.

---

## 7. Atomic Commit Sequence

Execute sequentially. Run every commit's proof command before checking off `[x]` and committing via Conventional Commits.

- [x] **Commit 1:** `feat(territory-battle): scaffold manifest, AGENTS.md, types, and 4 presets`
  - Work: Create `games/territory-battle/game.manifest.json`, `games/territory-battle/AGENTS.md` (<80 lines), `games/territory-battle/index.html` (Minimal Arcade Stage tokens/styles matching `MASTER.md`), `games/territory-battle/src/sim/types.ts`, and all 4 preset JSON files (`classic-pong-wars`, `quad-cannon-wheel`, `rps-showdown`, `underdog-comeback`).
  - Proof: `npm run validate:manifests && npm run typecheck`

- [x] **Commit 2:** `feat(territory-battle): implement 120hz grid, spatial hash, 3 modes, and engine`
  - Work: Implement `src/sim/grid.ts`, `src/sim/spatialHash.ts`, `src/sim/physics.ts`, `src/sim/scenario.ts`, `src/sim/engine.ts`, and `src/sim/index.ts` (120 Hz fixed-step, flat `Uint8Array` grid with `split`/`quadrants`/`asymmetric`/`pillars`/`cross-walls`, adaptive-substep ball/projectile grid capture & wall/core collision, anti-axis-lock nudge, `pong-wars` power-ups + `underdogBoost`, `cannon-wheel` 6-sector wheel + Heavy Shell condensation `MAX_PROJECTILES = 160` + anti-hoard forced release, `rps-arena` O(N) chase/flee steering + `conversion`/`elimination` + Endgame Surge, and deterministic `maxDurationSec` tie-breaking).
  - Proof: `npm run typecheck`

- [x] **Commit 3:** `test(territory-battle): add determinism, mechanics, anti-tunneling, and boundary tests`
  - Work: Create `tests/determinism.test.ts`, `tests/mechanics.test.ts` (all 3 modes, `2200 px/s` anti-tunneling test against thin walls/cells, `cannon-wheel` `MAX_PROJECTILES` cap + anti-hoard forced release + Capital Core elimination, `rps-arena` cyclic conversion & elimination, `underdogBoost`, all 4 presets terminate cleanly), `tests/scenario-storage.test.ts` (normalization & clamping; storage round-trip wired in Commit 5), and `tests/boundary.test.ts` (zero DOM/Canvas/Audio/`Math.random`/`Date.now`/`performance.now`, zero cross-game imports).
  - Proof: `npm test -- games/territory-battle`

- [x] **Commit 4:** `feat(territory-battle): implement dirty-tile 9:16 renderer, spinning wheels, FX, and avatars`
  - Work: Implement `src/render/themes.ts` (4 palettes), `src/render/assets.ts` (optional circular avatar cache + procedural vector emblems + Countryball expressive eyes helper), `src/render/particles.ts` (`FxSystem` with tile capture sparks, bomb shockwaves, projectile trails, micro shake, reduced-motion guard), `src/render/wheels.ts` (crisp 6-sector spinning wheel & pointer rendering + ammo counter badge), and `src/render/renderer.ts` (`1080×1920` stage, `renderedCells` offscreen `960×960` dirty-tile cache + `180 ms` flip pop, top live domination bar, corner turrets & Capital Cores, circular `avatarUrl` + `badge`/`ring` readout, victory banner).
  - Proof: `npm run typecheck && npm run build`

- [x] **Commit 5:** `feat(territory-battle): wire audio map, 2-tab minimal UI, storage, driver, and hub bridge`
  - Work: Implement `src/audio/soundMap.ts` (cooldown-gated pentatonic captures, wheel ticks, core impacts, explosions, victory via `@games/audio`), `src/ui/storage.ts` (`tb_custom_scenarios_v1`, `blob:` stripping, JSON import/export) + expand `tests/scenario-storage.test.ts`, `src/ui/controls.ts` (bottom safe-dock + 2-tab Minimal Arcade Studio: `Takımlar & Mod` + `Harita & Kurallar` with `Detay` and collapsed `Gelişmiş Ayarlar`), and `src/main.ts` (`GameBridge` + `window.__TERRITORY_BATTLE_DRIVER__` + live visual updates).
  - Proof: `npm run verify`

- [x] **Commit 6:** `docs(territory-battle): complete browser visual QA, archive plan 08, and refresh handoff`
  - Work: Run `npm run dev` and perform Browser Visual QA via browser subagent at both Desktop (`1440×900` inside `apps/hub`, confirming Weapon Ball, Block Breaker Race, Rotating Ring Escape, and Territory Battle all appear and run cleanly) and Mobile (`390×844` standalone/iframe), checking all 4 presets (`classic-pong-wars`, `quad-cannon-wheel`, `rps-showdown`, `underdog-comeback`), 2-tab Studio drawer, optional `avatarUrl` + `badge`/`ring`, and `0` console errors. Move `docs/plans/active/08-territory-battle.md` → `docs/plans/archive/08-territory-battle.md` and refresh `docs/NOW.md` (<60 lines) pointing to the next milestone.
  - Proof: `npm run verify` exit code `0` + Browser Visual QA screenshots verified with `0` console errors.

---

## 8. Pitfalls & Invariants Guardrails

- **Fast Ball / Shell Tunneling:** Always subdivide ball/projectile steps so `subStepDist <= Math.min(radius * 0.45, cellSize * 0.45)` — never check only the endpoint.
- **Axis-Locked Infinite Bouncing:** Enforce a minimum perpendicular velocity fraction (`>= 0.14 * speed`) via deterministic `rng` nudge on wall/tile bounces so `pong-wars` balls keep sweeping frontiers.
- **Projectile Swarm & Hoarding in `cannon-wheel`:** Always clamp `storedAmmo <= 2048`, enforce `MAX_PROJECTILES = 160` via Heavy Shell condensation (`power: 1..16`), and force `release` after 4 consecutive multiplier hits or `storedAmmo >= 512`.
- **Dirty-Tile Desync on Reset / Scenario Switch:** Compare `state.grid.cells` against the renderer's `renderedCells: Uint8Array` mirror every frame instead of maintaining a fragile event queue; on grid dimension change or mismatch, repaint changed tiles deterministically.
- **Audio Distortion & Rapid Rattling:** Gate `tile_capture >= 32ms`, `wheel_tick >= 24ms`, `unit_convert >= 35ms`, `core_hit >= 50ms`, and cap at `4` voices per batch; `@games/audio` handles master `DynamicsCompressorNode` limiting.
- **Headless Purity & Minimal Arcade Compliance:** Zero DOM/Canvas/Audio/`Math.random`/`Date.now`/`performance.now` in `src/sim/` (`tests/boundary.test.ts`), zero raw hex in component CSS, zero emojis in UI controls, zero `transition: all`, and zero developer telemetry text (`120 Hz`, `SEED #`) on the main stage.

---

## 9. Fresh-Session Opener

> `docs/NOW.md`, `docs/ARCHITECTURE.md`, `docs/INVARIANTS.md`, `design-system/2d-basic-games/MASTER.md` ve `docs/plans/active/08-territory-battle.md` dosyalarını oku. Plan 08'deki 6 atomik commit'i sırasıyla, kapsam dışına çıkmadan ve her commit'in kanıt komutunu doğrulayarak uygula.
