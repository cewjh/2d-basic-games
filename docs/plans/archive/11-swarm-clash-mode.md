# Plan 11: Territory Battle — Flexible `swarm-clash` Mode (`games/territory-battle`)

- **Status:** Completed & Archived (2026-12-01) — Commits `c88ca03`, `edb5ccb`, `656661a`
- **Scope:** `games/territory-battle/` + handoff docs (`docs/NOW.md`, plan lifecycle)

---

## 1. Objective & Explicit Non-Goals

- **Goal:** Keep classic **Taş-Kağıt-Makas** (`rps-arena`) untouched with its authentic 3-faction cyclic rules while adding a new 4th game mode — **Sürü Savaşı (`swarm-clash`)** — designed for flexible **2–4 custom teams** (custom names, colors, emblems, uploaded avatars) with dynamic, non-cyclic swarm combat:
  1. **Zero Passive 2-Team Fleeing:** Replace cyclic predator-prey lock-in with symmetric squad combat driven by **12-direction Context Steering (Interest & Danger maps)** + light Boids cohesion/alignment, so when 2 teams remain both sides actively attack until a decisive finish.
  2. **Unified `unitHp` (`1..6`, default `1`) + Contact Rule (`conversion` | `elimination`):**
     - At `unitHp = 1` (default), a deterministic local combat-edge score (**home turf + nearby ally support + charge momentum + small RNG tie-breaker**) resolves clashes in **one touch** (instant conversion or elimination with anti-cascade grace) — preserving the visceral excitement of TKM without cyclic dead-ends.
     - At `unitHp = 2..6`, clashes deal damage with crisp knockback and render a subtle circular HP arc around each unit (`HP = 1` hides the HP arc for a clean silhouette).
  3. **Full Custom Team Freedom & Studio UX:** Unlock adding/removing `2–4` custom teams, picking emblems/avatars, and toggling expressive eyes in `swarm-clash`; upgrade the Studio mode selector to a clean `2×2` mobile-safe grid; add a balanced 4-team built-in preset (`scenarios/swarm-clash.json`).
- **Explicit Non-Goals (DO NOT DO in this plan):**
  - Do NOT alter `rps-arena` cyclic rules (`rpsBeats`), 3-faction lock, 120° tri-sector layout, or shape-coded Rock/Paper/Scissors rendering.
  - Do NOT modify `packages/core/*`, `packages/audio/*`, `apps/hub/*`, other games (`weapon-ball`, `block-breaker`, `ring-escape`), `vite.config.ts`, `tsconfig.json`, `package.json`, `public/*`, `wrangler.jsonc`, or `.githooks/*`.
  - Do NOT add new npm dependencies or external copyrighted assets.
  - Do NOT weaken simulation invariants (`120 Hz` fixed-step, pure `src/sim/` with zero DOM/Canvas/Audio/`Math.random`/`Date.now`, bit-for-bit seed determinism).

---

## 2. Locked Decisions & Ruled-Out Alternatives

1. **New 4th Mode `swarm-clash` Alongside Preserved `rps-arena` (Ruled Out: Modifying TKM Rules When 2 Teams Remain):**
   - Breaking RPS dominance mid-match contradicts Rock-Paper-Scissors identity and still locks the mode to 3 fixed factions. Adding `swarm-clash` preserves classic RPS while giving custom 2–4 team battles a dedicated, flexible swarm engine.
2. **Unified Combat-Edge Formula Supporting Both `unitHp = 1` and `unitHp = 2..6` (Ruled Out: Separate Instant-Touch vs. RPG Modes):**
   - A single `unitHp` knob (`1..6`, default `1`) combined with `rpsRule` (`'conversion' | 'elimination'`) covers both instant-touch conversions (`unitHp = 1`) and multi-hit brawls (`unitHp = 2..6`) with zero duplicate UI or branching bloat.
3. **12-Direction Context Steering with Preallocated Buffers (Ruled Out: Single-Target Weighted Vector Sum):**
   - Using preallocated `Float64Array(12)` Interest/Danger maps prevents vector cancellation, corner-locking, and robotic single-target chasing while adding zero per-tick GC pressure.
   - Tactical low-HP pull-back activates **only** when `unitHp >= 2 && hp === 1`; at `unitHp === 1`, enemies never write Danger so clashes stay fast and decisive.
4. **Reuse `state.rpsUnits` Collection with Optional Combat Fields (Ruled Out: Duplicating Parallel `swarmUnits` Arrays):**
   - Adding optional `hp?: number`, `maxHp?: number`, `hitFlash?: number` to `RpsUnitEntity` keeps `main.ts` live visual updates, `presentation.ts` share tracking, and existing unit tests 100% backwards-compatible while keeping `renderRpsUnit()` and `renderSwarmUnit()` visually distinct.
5. **Default Preset `scenarios/swarm-clash.json` (`4` CVD-Safe Teams, `unitHp: 1`, `rpsRule: 'conversion'`):**
   - Showcases 4 custom teams (`Kızıl`, `Buzul`, `Altın`, `Eflatun`) on `quadrants` with instant-touch conversion (`unitHp: 1`), `16` units/team (`64` total), and a headlessly verified curated seed (`24–46 s`, `>= 4` lead changes, balanced 60-seed win rates).
6. **Design-System Compliant `2×2` Mode Grid & 4-Card HUD Polish (Ruled Out: Squishing 4 Mode Buttons Into 1 Row):**
   - Adding `.tb-seg.is-modes { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: row; }` in `games/territory-battle/index.html` using existing CSS tokens guarantees clean mobile (`390×844`) tap targets (`≥ 36 px` height) and zero text clipping; `renderSingleRowTeamStrip` scales `badgeR = 22` when `count === 4` so 4 team cards fit `ARENA_SIZE = 960` comfortably.

---

## 3. Strict File Scope

- **Create:**
  - `games/territory-battle/scenarios/swarm-clash.json`
- **Modify:**
  - `games/territory-battle/src/sim/types.ts`
  - `games/territory-battle/src/sim/grid.ts`
  - `games/territory-battle/src/sim/scenario.ts`
  - `games/territory-battle/src/sim/physics.ts`
  - `games/territory-battle/src/sim/engine.ts`
  - `games/territory-battle/src/sim/index.ts`
  - `games/territory-battle/src/render/presentation.ts`
  - `games/territory-battle/src/render/renderer.ts`
  - `games/territory-battle/src/ui/controls.ts`
  - `games/territory-battle/src/main.ts`
  - `games/territory-battle/index.html`
  - `games/territory-battle/tests/determinism.test.ts`
  - `games/territory-battle/tests/mechanics.test.ts`
  - `games/territory-battle/tests/scenario-storage.test.ts`
- **Do Not Touch:**
  - `packages/*`, `apps/*`, `games/weapon-ball/*`, `games/block-breaker/*`, `games/ring-escape/*`
  - `games/territory-battle/scenarios/rps-showdown.json`
  - `vite.config.ts`, `package.json`, `public/*`, `wrangler.jsonc`, `.githooks/*`

---

## 4. Exact Technical Contracts & Symbols

### A. Types, Dynamic N-Team Voronoi Maps & Scenario Normalization (`src/sim/types.ts`, `src/sim/grid.ts`, `src/sim/scenario.ts`)
- `TerritoryMode = 'pong-wars' | 'cannon-wheel' | 'rps-arena' | 'swarm-clash'`
- `TerritoryRulesConfig`: add `unitHp: number;` (clamped `1..6`, default `1`).
- `RpsUnitEntity`: add optional `hp?: number; maxHp?: number; hitFlash?: number;` (keeps existing test fixtures valid; `engine.ts` always initializes `hp`, `maxHp`, `hitFlash = 0` on spawn).
- **Unified Dynamic N-Team Voronoi + Lloyd Map Partitioning (`src/sim/grid.ts`):**
  - Replace hardcoded `assignQuadrantSlot`, `assignSplitSlot`, and `assignTriSectorSlot` with unified `generateDynamicVoronoiSeeds(size, teamCount, organicSeed?)` + `assignVoronoiWithLloyd(...)`:
    - `computeTeamAngle(index, teamCount) = -Math.PI + ((teamCount - 2) / Math.max(1, teamCount)) * (Math.PI / 2) + (index * Math.PI * 2) / Math.max(1, teamCount)`
    - Works identically for any `N` (`2, 3, 4, 5+`) without per-team-count branches; optional `organicSeed` adds deterministic `createRng(organicSeed)` rotation & jitter followed by Lloyd relaxation so areas converge to `100% / N`.
    - `asymmetric` assigns `slot 1` to the `12%` stronghold and dynamically partitions remaining cells among `N - 1` teams; `pillars` and `cross-walls` apply obstacle layers over the dynamic partition.
- `isUnitArenaMode(mode: TerritoryMode): boolean` exported from `src/sim/scenario.ts` & `src/sim/index.ts` (`return mode === 'rps-arena' || mode === 'swarm-clash';`).
- `normalizeScenario()` in `src/sim/scenario.ts`:
  - Add `'swarm-clash'` to `VALID_MODES`.
  - Default `mapLayout` for `'cannon-wheel'` → `'quadrants'`, else `'split'`.
  - `unitHp: clampInt(rawRules.unitHp, 1, 6, 1)`.
  - `showEyes`: default `!isUnitArenaMode(gameMode)` when not explicitly boolean.
  - `targetCount`: `gameMode === 'rps-arena' ? 3 : Math.max(2, Math.min(4, raw.teams.length))`.
  - `fallback` & `emblem`: `'swarm-clash'` uses `DEFAULT_TEAM_PALETTE` and honors custom `source.emblem`, `color`, `label`, `avatarUrl`.

### B. Context Steering & Unified Clash Physics (`src/sim/physics.ts`, `src/sim/engine.ts`)
- Export `stepSwarmUnits(units, spatialHash, grid, unitSpeed, rule, unitHp, endgameSurge, dt, rng): RpsStepResult` from `src/sim/physics.ts` and `src/sim/index.ts`:
  - Precomputed 12-direction unit vectors (`CONTEXT_DIR_COUNT = 12`) and module-level reusable `Float64Array(12)` interest/danger buffers (reset to `0` per unit — zero allocations in loop).
  - **Steering pass:**
    - `steerRadius = 280`, `chaseSpeed = endgameSurge ? unitSpeed * 1.24 : unitSpeed`.
    - Local enemies write Interest (`dot > 0`) scaled by proximity and low-HP priority (`1 + (maxHp - hp) * 0.25`); if no local enemy exists, global nearest-enemy lookup writes directional Interest (`+1.2`).
    - Allies within `minSep = (u.radius + other.radius) * 1.65` write Danger (preserving spacing and preventing blob-stacking); allies between `minSep` and `155 px` contribute mild cohesion Interest (`+0.24`) and velocity alignment (`+0.18`).
    - Walls/bounds within `46 px` write directional Danger so units slide smoothly around arena borders and `CELL_WALL` pillars.
    - When `unitHp >= 2 && (u.hp ?? 1) === 1`: enemies within `95 px` add mild Danger (`+0.70`) and allies (`> minSep`) add extra Interest (`+0.45`) for brief tactical pull-back; when `unitHp === 1`, enemies never add Danger.
    - Danger masking zeros directions with `danger[k] >= 0.85` (fallback to minimum-danger slot if all 12 are masked), blends top safe directions + `rng.range(-0.08, 0.08)`, smooth-steers (`dt * 8.5`), and integrates in 2 substeps with `CELL_WALL` AABB collision + tile capture under unit center.
  - **Unified pairwise clash resolution:**
    - Skip pairs if either unit has `convertCooldown > 0` or `convertFlash > 0` (anti-cascade guard).
    - Compute deterministic `combatEdge(unit, opponent, unitAllyCount, grid, rng)`:
      - Home turf (`getCell(grid, col, row) === unit.teamSlot`): `+1.0`
      - Nearby ally support (`<= 96 px`, capped at `4`): `+0.40 * count`
      - Impact charge (`max(0, dot(unitVelNorm, dirToOpponent))`): `+0.35`
      - Tie-breaker: `rng.range(-0.25, 0.25)`
    - Higher edge wins the clash (`winner`, `loser`), margin `diff = winnerEdge - loserEdge`:
      - **`unitHp === 1`:** `loser` drops to `0 HP` in one touch → immediate conversion (`loser` adopts winner's team fields, `hp = 1`, `convertFlash = 0.55`, `convertCooldown = 0.16`, `winner.convertCooldown = 0.16`, emit `conversions`) OR immediate elimination (`eliminatedIndices.add`, paint center + 4-neighbors in winner's slot, `winner.convertCooldown = 0.14`, emit `eliminations`).
      - **`unitHp >= 2`:** `loser` takes `diff >= 0.9 ? 2 : 1` damage (`loser.hitFlash = 0.16`); `winner` takes `diff >= 1.1 ? 0 : 1` counter-damage (clamped `>= 1` if loser died this tick so winner survives the clash cleanly); both receive `convertCooldown = 0.18` and elastic separation knockback. If `loser.hp <= 0`, apply `conversion` (reset `hp = maxHp`, `convertFlash = 0.55`) or `elimination` (paint cross + remove).
- **`src/sim/engine.ts`:**
  - Spawn `rpsUnits` for both `'rps-arena'` and `'swarm-clash'` (`unitRadius = 19`, `hp = unitHp`, `maxHp = unitHp`, `hitFlash = 0`).
  - Dispatch `stepSwarmArena(dt)` when `gameMode === 'swarm-clash'`, reusing tile capture / `unit_convert` / `unit_eliminated` event recording.
  - Trigger `endgameSurge` when `(teams.length > 2 && activeSlots.length === 2)` OR `(elapsedSec >= maxDurationSec * 0.55)` so 2-team and 3/4-team matches both finish briskly via `'last_faction'`.
  - Use `isUnitArenaMode(this.state.gameMode)` in `syncStats()`, `checkWinConditions()`, and `computeStandings()`.

### C. Presentation, Rendering, UI & Preset (`presentation.ts`, `renderer.ts`, `controls.ts`, `index.html`, `main.ts`, `scenarios/swarm-clash.json`)
- **`presentation.ts`:**
  - Use `isUnitArenaMode(state.gameMode)` for share calculation (`unitCount / rpsUnits.length`) and lead tracking.
  - In `buildIntroHook()`: for `'swarm-clash'`, return `2` teams → `${t1} vs ${t2}`, else `'SÜRÜ SAVAŞI'`.
- **`renderer.ts`:**
  - Keep `renderRpsUnit()` untouched for `'rps-arena'`. Add `renderSwarmUnit(ctx, u, showEyes)` for `'swarm-clash'`:
    - Circular team-colored actor (`r = u.radius`), ground shadow, custom `avatarUrl` (clipped) OR procedural `u.emblem` (`getContrastInk(u.color)`), optional `drawExpressiveEyes` when `showEyes` is true, `#0D0E11` + `#F3F4F6` crisp double rim.
    - When `(u.maxHp ?? 1) > 1`: draw clean radial HP arc around `r + 3.5` showing `hp / maxHp` ratio (`#F3F4F6` / warning `#FACC15` at `1 HP`). When `maxHp === 1`, omit HP arc.
    - `convertFlash > 0`: `3.5 px` white outer halo (`r + 4`); `hitFlash > 0`: subtle warm highlight tint (`mixHex(u.color, '#FFFFFF', 0.42)`).
  - Update mode title (`'SÜRÜ SAVAŞI'`), HUD domination bar & `renderSingleRowTeamStrip` (`badgeR = count >= 4 ? 22 : count === 3 ? 26 : 32`, `br · %` metric), bottom status pill (`TEK DOKUNUŞ · DÖNÜŞTÜRME` / `${unitHp} CAN · ELEME` / surge text), and surge ribbon (`SON 2 TAKIM · HIZLANMA!` / `SICAK CEPHE · HIZLANMA!`) using `isUnitArenaMode()`.
- **`ui/controls.ts` & `index.html`:**
  - Add `{ id: 'swarm-clash', label: 'Sürü Savaşı' }` to `MODE_LABELS`.
  - Give mode segmented container `.tb-seg.is-modes` (`2×2` grid CSS rule in `index.html`, token-only, zero raw hex, zero `transition: all`).
  - Switching to `'swarm-clash'` sets appropriate default layout (`quadrants` for 4, `pillars` for 3, `split` for 2) and `showEyes = false`, while keeping `add/remove` (`2–4` teams), emblem picker, and avatar uploader fully enabled.
  - In `renderMapTab()` for `'swarm-clash'`: `Grup Birimi (10-40)`, `Birim Hızı (120-360)`, `Birim Canı (1-6, 1=Tek Dokunuş)`, and `Temas Kuralı` (`Dönüştürme` | `Eleme`).
- **`main.ts` & `scenarios/swarm-clash.json`:**
  - Add `swarmClash` preset (`id: 'swarm-clash'`, `name: 'Sürü Savaşı (4 Takım)'`, `gameMode: 'swarm-clash'`, `unitsPerTeam: 16`, `unitSpeed: 170`, `unitHp: 1`, `rpsRule: 'conversion'`, `mapLayout: 'quadrants'`, `maxDurationSec: 55`, curated balanced seed) to `PRESET_SCENARIOS`.

---

## 5. Atomic Commit Sequence & Proof Commands

- [x] **Commit 1 — `feat(territory-battle): add swarm-clash mode simulation and context steering`** (`c88ca03`)
  - Scope: `src/sim/types.ts`, `src/sim/grid.ts`, `src/sim/scenario.ts`, `src/sim/physics.ts`, `src/sim/engine.ts`, `scenarios/swarm-clash.json`, `tests/mechanics.test.ts` (`core-duel` test alignment for dynamic grid).
  - Implemented unified N-team dynamic Voronoi + Lloyd maps in `grid.ts`, dynamic corner anchors & wheel docks in `engine.ts`, `swarm-clash` types, normalization (`unitHp` `1..6`, default `1`), 12-direction Context Steering, unified `unitHp` clash resolution, and curated 4-team preset (`seed: 20263290`, `27.85 s`, `6` lead changes, `last_faction`).
  - Proof: `npm run typecheck; npx vitest run games/territory-battle/tests/boundary.test.ts` + 60-seed balance scan (`{ Buzul: 17, Altın: 15, Kızıl: 14, Eflatun: 14 }`, `0` timeouts, avg `15.65 s`).
- [x] **Commit 2 — `feat(territory-battle): render swarm-clash units, HUD, and Studio controls`** (`edb5ccb`)
  - Scope: `src/render/presentation.ts`, `src/render/renderer.ts`, `src/ui/controls.ts`, `src/main.ts`, `index.html`.
  - Wired `renderSwarmUnit` (custom emblems/avatars, optional HP arc for `unitHp >= 2`, clean silhouette for `unitHp = 1`), 4-team HUD strip scaling, `2×2` Studio mode selector, `Birim Canı (1-6, 1=Tek Dokunuş)` & `Temas Kuralı` controls, and `PRESET_SCENARIOS` registration.
  - Proof: `npm run typecheck; npm run build`.
- [x] **Commit 3 — `test(territory-battle): verify swarm-clash determinism, dynamic Voronoi maps, and HP modes`** (`656661a`)
  - Scope: `src/sim/physics.ts` (lone 1 HP survivor aggression + winner HP clamp), `tests/determinism.test.ts`, `tests/mechanics.test.ts`, `tests/scenario-storage.test.ts`.
  - Added determinism coverage for `swarm-clash.json`, tests for `N = 2, 3, 4, 5` dynamic Voronoi balance & organic seeds, `2/3/4` custom teams, instant conversion at `unitHp = 1` with anti-cascade grace, multi-hit HP reduction + elimination at `unitHp = 3`, and active 2-team engagement.
  - Proof: `npm run verify` exited `0` (`27` test files, `148` tests green) + mobile (`390×844`) Browser QA (`0` console/page errors).

---

## 6. Archive Notes

- Completed and verified cleanly across all 27 Vitest suites (`148` tests) and live `390×844` Browser Visual QA; archived under `docs/plans/archive/11-swarm-clash-mode.md`.
