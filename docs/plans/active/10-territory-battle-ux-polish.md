# Plan 10: Territory Battle — Spectator UX, Visual Polish & Pacing Overhaul (`games/territory-battle`)

- **Status:** Active — Awaiting Execution Approval (2026-12-01)
- **Scope:** `games/territory-battle/` + shared `docs/SPECTATOR_UX_PRINCIPLES.md` + handoff docs (`docs/NOW.md`, plan archive)

---

## 1. Objective & Explicit Non-Goals

- **Goal:** Elevate **Territory Battle** (`games/territory-battle/`) from a functional dark-dashboard prototype into a broadcast-grade, scroll-stopping `9:16` (`1080×1920`) watch-only spectator experience across all 3 modes (`pong-wars`, `cannon-wheel`, `rps-arena`), all 4 presets, all 4 themes, and both mobile (`390×844`) and Hub desktop (`1440×900`) viewports, guided by [`docs/SPECTATOR_UX_PRINCIPLES.md`](../../SPECTATOR_UX_PRINCIPLES.md):
  1. **Broadcast HUD & Mobile Legibility:** Replace duplicate top/dock stats and `Math.round()` `%101` sums with a single-source top domination bar (`computeRoundedShares()` summing to `100%`, `50%` midpoint tick, `200 ms` eased segment glide, `350 ms` delayed ghost-bar, hysteresis-guarded leader crown, `44 px` tabular timer with crimson/amber tenths in final `10 s`), single-row 2/3-column team strip (eliminating the lonely centered 3rd card in RPS), and legible `cannon-wheel` cards (`24–28 px` contrast-safe wheel slices, `40 px` ammo counter, winning-sector highlight).
  2. **Tactile Arena, Visual Identity & CVD Safety:** Add dynamic leader-tinted ambient backdrop, subtle cell bevel/depth, glowing frontier seams, `110 ms` team-tinted capture flash (replacing `180 ms` pure white), high-contrast double-rimmed glowing balls (`r = 19` dark-disc RPS units), self-explanatory power-ups (`r = 24`, rotating halo, micro-label `BOMBA` / `×2 TOP` / `DELİCİ` / `DEV`), and CVD-safe 4th default team **Eflatun (`#D946EF`)** replacing Emerald `#10B981` + automatic luminance contrast ink (`getContrastInk`).
  3. **T0–T4 Spectator Game Feel & Choreography:** Implement `PresentationDirector` (`src/render/presentation.ts`) and pooled additive FX (`src/render/particles.ts`) with `0.95 s` translucent live opening hook, velocity/impact squash & stretch, turret barrel recoil + muzzle flash, pre-baked glow sprites (zero `shadowBlur`), `easeOutBack` floating world pop-ups, deterministic 1D value-noise `trauma²` + `±1.8°` roll camera shake, T2/T4 hit-stop (`75 ms` / `170 ms`), climax `0.24×` slow-mo + `1.16×` finish zoom, lead-change crown transfer + ribbon, and a staged confetti Victory Card with headline stat — all strictly outside `src/sim/` and bypassed under `prefers-reduced-motion`.
  4. **Dramatic Match Pacing & Curated Seeds:** Tune `pong-wars` late surge (`endgameSurge` at `60%` duration), `underdogBoost` (`+50%` trailing speed + `60%` frontier-biased power-up spawns), `cannon-wheel` corner turret sweep (`0.39π` amplitude so turrets threaten rival cores + Heavy Shell penetration + `55%` surge), `rps-arena` breathable speed (`175`) + larger unit radius (`19`), and curate deterministic seeds for all 4 presets so matches run ~`28–55 s` with decisive finishes.
  5. **Dynamic Combo Audio & Dock Chrome:** Upgrade `soundMap.ts` with combo-streak pentatonic pitch ladder, distinct power-up signatures, lead-change & countdown stingers, and `180 ms` blast ducking; fix `<select>` double-chevron/truncation in `index.html` + `controls.ts`, and add `1× / 2×` speed toggle and `"Temiz Sahne"` (Clean Stage, `H` shortcut) to the bottom dock in strict compliance with [`design-system/2d-basic-games/MASTER.md`](../../../design-system/2d-basic-games/MASTER.md).
- **Explicit Non-Goals (DO NOT DO in this plan):**
  - Do NOT add new npm packages, WebGL shaders, PixiJS, Phaser, or external audio/image assets.
  - Do NOT modify `packages/core/*`, `packages/audio/*`, `apps/hub/*`, `games/weapon-ball/*`, `games/block-breaker/*`, `games/ring-escape/*`, `vite.config.ts`, `tsconfig.json`, `package.json`, `public/*`, `wrangler.jsonc`, or `.githooks/*`.
  - Do NOT break or weaken existing simulation invariants (`120 Hz` fixed-step, zero DOM/Canvas/Audio/`Math.random`/`Date.now`/`performance.now` in `src/sim/`, `2200 px/s` anti-tunneling, `>= 0.14 * speed` anti-axis-lock, `MAX_BALLS = 24`, `MAX_PROJECTILES = 160`, `MAX_STORED_AMMO = 2048`, anti-hoard forced release, and bit-for-bit seed determinism).

---

## 2. Locked Decisions & Ruled-Out Alternatives

1. **Preserve `ARENA_X = 60`, `ARENA_Y = 400`, `ARENA_SIZE = 960` (Ruled Out: Moving Arena Coordinates):**
   - Keeping `ARENA_X/Y/SIZE` unchanged guarantees zero regressions across grid math and existing unit tests (`mechanics.test.ts`, `determinism.test.ts`). We restructure the top HUD (`y: 16..244`), upper dock strip (`y: 256..386`), lower dock/status strip (`y: 1378..1548`), and clean bottom caption/control buffer (`y: 1560..1920`) cleanly around `ARENA_Y = 400`.
2. **Presentation-Only Time Dilation & Camera Transforms (Ruled Out: Putting Hit-Stop or Slow-Mo Inside `src/sim/`):**
   - `PresentationDirector` in `src/render/presentation.ts` wraps `main.ts` render pacing (`hitStopSec`, `slowMoScale`, `cameraZoom`) while `TerritoryBattleEngine` always steps deterministically at `120 Hz`. `window.__TERRITORY_BATTLE_DRIVER__.stepFrame()` steps pure simulation without presentation freeze so headless determinism and video pipelines stay exact.
3. **CVD-Safe 4th Team Color `#D946EF` & Auto Contrast Ink (Ruled Out: Keeping `#FF4D2E` vs. `#10B981` Default Pair):**
   - Red `#FF4D2E` and Emerald `#10B981` collapse in deuteranopia/protanopia (`1.30:1` luminance separation). Replacing 4th default team Emerald with **Eflatun (`#D946EF`, accent `#F5D0FE`)** across `scenario.ts`, `controls.ts`, and `quad-cannon-wheel.json`, plus using `getContrastInk(bgHex)` on bright fills (`#FACC15`, `#38BDF8`, `#D946EF`), resolves both CVD collision and white-on-bright WCAG failures. Users may still pick custom colors in Studio.
4. **Largest-Remainder Share Rounding & Hysteresis Leader Tracking (Ruled Out: Raw `Math.round()`):**
   - `computeRoundedShares()` guarantees non-zero team shares sum to exactly `100%` (eliminating `%101` HUD drift). `LeadTracker` requires `≥ 1.5%` lead margin sustained for `≥ 0.40 s` (after `t >= 3.0 s`) before declaring a lead change so close `50/50` crossings never flicker.
5. **WCAG-Safe Team-Tinted Capture Flash & Pre-Baked Glow Sprites (Ruled Out: `180 ms` Pure White Flash & Per-Frame `shadowBlur`):**
   - Bulk cell captures tint `48%` toward `#FFFFFF` over `110 ms` (`mixHex(teamColor, '#FFFFFF', 0.48)`), preserving team hue on compressed video. Full-stage impact flashes are rate-limited to `≤ 1 / 500 ms` at `alpha ≤ 0.24` (strictly under WCAG 2.3.1 `3/s`). Glow halos use `GlowSpriteCache` offscreen radial gradients + single-pass `'lighter'` blending (zero `shadowBlur`).
6. **Earned, Visible Pacing Escalation & Curated Presets (Ruled Out: Secret Unreadable Rubber-Banding):**
   - Every pacing twist (`endgameSurge` speed/power-up ramp, `underdogBoost` aura + frontier-biased spawns, `cannon-wheel` wider sweep + Heavy Shell penetration) is explicitly surfaced visually via auras, HUD badges, and floating tags, and all 4 built-in preset seeds are verified headlessly to finish decisively in `~28–55 s`.
7. **Minimal Dock Extensions & Chromium `<select>` Fix (Ruled Out: Cluttering the Stage with Multi-Row Toolbars):**
   - Keep the single-row floating bottom dock (`tb-dock`) from `MASTER.md`, fix native picker double-arrows (`select::picker-icon` / clean `text-overflow`), and add only two compact icon/pill buttons: `1× / 2×` speed toggle and `"Temiz Sahne"` (clean stage mode with `H` shortcut and unobtrusive floating restore pill).

---

## 3. Exact Technical Specifications & Contracts

### A. Simulation Pacing, Core Reach & Curated Seeds (`src/sim/` + `scenarios/*.json`)

- **`src/sim/types.ts`:**
  - Add optional non-breaking presentation/summary metadata if useful, or keep `SimEvent` clean; extend `SimEvent` with `powerup_pickup` carrying `label?: string` or keep existing fields and add `'surge_started'` / reuse `'endgame_surge'` (`{ type: 'endgame_surge'; remainingSlots: number }`) across all modes so `pong-wars` and `cannon-wheel` also emit `endgame_surge` once when late-match escalation activates.
- **`src/sim/engine.ts` (`pong-wars`):**
  - **Late Escalation:** When `elapsedSec >= maxDurationSec * 0.60` and `!state.endgameSurge`, set `state.endgameSurge = true` and emit `{ type: 'endgame_surge', remainingSlots: activeTeamSlots }`. During `endgameSurge`, multiply ball `targetSpeed` by `1.28` and multiply `powerupSpawnTimer` interval by `0.68`.
  - **Visible Underdog Comeback (`rules.underdogBoost`):** For any team with `sharePct < 32`, boost `targetSpeed` by `1 + ((32 - sharePct) / 32) * 0.50` (up to `1.50×`). In `spawnPowerup()`, when `rules.underdogBoost` is true and a trailing team exists (`sharePct < 35`), spend `60%` of spawn rolls picking a non-wall cell within `±5` cells of the trailing team's frontier (cells belonging to opponents adjacent to the trailing team, or within `6` cells of its centroid) so power-ups spark real contested battles rather than piling up deep inside the dominant team's backline.
- **`src/sim/engine.ts` & `src/sim/physics.ts` (`cannon-wheel`):**
  - Expand corner `getCornerAnchors()` `sweepAmplitudeRad` from `0.22 * Math.PI` → `0.39 * Math.PI` (reaching both adjacent corner cores and deep diagonal lanes).
  - Tune `WHEEL_SPIN_PERIOD_SEC = 1.45` (from `1.65`) and starting `storedAmmo = 3` (from `2`).
  - When `elapsedSec >= maxDurationSec * 0.55` and `!state.endgameSurge`, set `state.endgameSurge = true` (`endgame_surge` event) and spin wheels `1.25×` faster.
  - In `stepProjectileOnGrid()` (`physics.ts`): Heavy Shells (`proj.power >= 4` or `proj.isBomb`) retain `1` extra splash/penetration momentum when flipping neutral/enemy cells (only decrementing `1` power per `2` cells crossed after the first flip when `proj.power >= 6`, or exploding in a `1.4`-cell mini-burst on core/final impact) while preserving `MAX_PROJECTILES = 160` and `proj.power = 0` on `CELL_WALL`/arena bounds. Verify `core` damage reaches rival corners during normal runs.
- **`src/sim/engine.ts` (`rps-arena`):**
  - Increase `unitRadius` from `15` → `19` (`minX/maxX` margin `20` → `22`) so silhouettes read crisply on `390 px` phones.
- **`src/sim/scenario.ts` & `src/ui/controls.ts`:**
  - Change 4th entry in `DEFAULT_TEAM_PALETTE` and `DEFAULT_ADD_TEAM_COLORS` from `#10B981` (`Zümrüt`) to `#D946EF` (`Eflatun`, `accentColor: '#F5D0FE'`).
- **4 Curated Preset JSONs (`scenarios/*.json`):**
  - Tune rules & verify deterministic seeds headlessly (via Node script / test) so every preset satisfies bounded exciting runtime (`~25–55 s`), non-trivial lead tension, and decisive victory:
    - `classic-pong-wars.json` (`dominationPct: 82`, `maxDurationSec: 55`, curated seed with `>= 2` lead swings and decisive domination or tight surge finish).
    - `quad-cannon-wheel.json` (4th team `#D946EF` `Eflatun`, `coreHp: 18`, `wheelSpeedDeg: 300`, `dominationPct: 75`, `maxDurationSec: 60`, curated seed where at least 1 core is destroyed / real core pressure occurs).
    - `rps-showdown.json` (`unitsPerTeam: 22`, `unitSpeed: 175`, `maxDurationSec: 55`, curated seed running `24–48 s` with dramatic 2-faction `endgameSurge` reversal).
    - `underdog-comeback.json` (`maxDurationSec: 55`, `powerupIntervalSec: 4.0`, `dominationPct: 80`, curated seed where Team 1 `Kızıl` breaks out of `%12` and stages a genuine competitive rally / comeback).

### B. Presentation Director & Pure Helpers (`src/render/presentation.ts` + `tests/presentation.test.ts`)

Export pure, Node-testable utilities and stateful presentation controller:
- `computeRoundedShares(items: ReadonlyArray<{ id: string; rawPct: number }>): Record<string, number>`
  - Largest-remainder apportionment: floors values, distributes remainder `100 - sum(floors)` by descending fractional part (tie-broken by item order). When total `<= 0`, returns `0` for all.
- `getContrastInk(hex: string): '#0B1020' | '#F3F4F6'`
  - Parses `#RRGGBB`, computes WCAG relative luminance `L`, returns `'#0B1020'` when `L > 0.34`, else `'#F3F4F6'`.
- `mixHex(hexA: string, hexB: string, t: number): string`
  - Linear RGB interpolation clamped to `[0, 1]`.
- `easeOutBack(t: number): number` & `easeOutCubic(t: number): number`
- `LeadTracker`:
  - Tracks `currentLeaderId`, `pendingLeaderId`, `pendingSinceSec`, `leadChanges`, `lastChangeAtSec`.
  - Updates at `elapsedSec`: ignores changes before `t = 2.5 s` (records initial leader without fanfare); once running, requires candidate share `>= currentLeaderShare + 1.5` sustained for `>= 0.40 s` before emitting `{ changed: true, newLeaderId, oldLeaderId }`.
- `PresentationDirector`:
  - **Time Dilation:** `hitStopSec` (max `0.20 s`), `slowMoTimerSec` & `slowMoScale` (`0.24`), returning `effectiveSimDt` for `main.ts` (`0` during hit-stop, `dt * slowMoScale` during slow-mo, bypassed when `reducedMotion` is true).
  - **Opening Hook & Lead Banner:** `introTimer` (`0.95 s` countdown from `reset()`), `leadBanner` (`{ label, color, timer }`, `0.95 s`), `surgeBannerTimer` (`1.1 s`).
  - **Camera Zoom (`getCameraTransform()`):** `{ zoom, focusX, focusY }` smoothly interpolating `1.0 → 1.04` (T2 punch) and `1.0 → 1.16` (T4 core destroy / match win) toward impact coordinates, returning via `easeOutCubic`.
  - **Bar & Ambient Smoothing:** `displayShares: Record<string, number>` (`200 ms` smoothing), `ghostShares: Record<string, number>` (`350 ms` trailing decay for lost territory visualization), `ambientColor` smoothly lerped toward current leader's color.
  - **Actor Juice Maps:** Per-ball squash/stretch `{ scaleX, scaleY, angleRad, timer }` triggered on velocity change / capture burst, per-turret `{ recoilOffset, muzzleTimer }` triggered on `turret_salvo`.
  - **Victory Choreography:** `victoryElapsedSec` driving staggered 4-beat reveal (`0.0–0.35 s` dim scrim, `0.25–0.65 s` `easeOutBack` card + hero title, `0.55–1.10 s` standings count-up, `1.10 s+` settled share frame).

### C. Pooled Additive FX & Deterministic Shake (`src/render/particles.ts`)

- **Fixed Swap-Remove Pools:**
  - `ParticlePool` (`MAX_PARTICLES = 320`, supports `'spark'` additive circles/streaks and `'confetti'` spinning victory rectangles with light gravity).
  - `ShockwavePool` (`MAX_SHOCKWAVES = 32`, dual-ring support for T2/T4 blasts).
  - `FloatingPopupPool` (`MAX_POPUPS = 10`, spatial push-apart `dy >= 28 px` on spawn, `easeOutBack` scale-in over `160 ms`, upward drift `44 px`, `750 ms` life). Pop-ups spawn on: `bomb_blast` (`BOMBA! +N`), `powerup_pickup` (`×2 TOP!`, `DELİCİ!`, `DEV TOP!`), `wheel_spin` jackpot (`×4`, `×8`, `BOMBA!`), `core_destroyed` (`YIKILDI!`).
- **Pre-Baked Glow Cache (`GlowSpriteCache`):**
  - Lazily caches `64×64` radial-gradient offscreen canvas sprites keyed by `hex` color (zero `shadowBlur` in draw loops).
- **WCAG-Safe Stage Flash:**
  - `StageFlash`: `cooldown >= 0.50 s`, max `alpha = 0.22`, rapid `180 ms` decay, disabled when `reducedMotion` is true.
- **Deterministic 1D Smooth Value-Noise `trauma²` Shake:**
  - `trauma ∈ [0, 1]` decaying at `-2.2 / s`; `shake = trauma * trauma`; produces `{ x, y, rollRad }` (`±14 px`, `±1.8°`) using smooth deterministic cosine/value interpolation over `noisePhase` (never raw `Math.random()`).

### D. Stage, Broadcast HUD, Wheels & Victory Overhaul (`themes.ts`, `assets.ts`, `wheels.ts`, `renderer.ts`)

- **`themes.ts`:** Add subtle theme contrast tokens (`cellHighlightAlpha`, `cellShadeAlpha`, `ambientTintAlpha`, `pillBg`) tuned per theme.
- **`assets.ts`:**
  - Upgrade `drawProceduralEmblem()` and add `drawPowerupGlyph()` (`bomb`, `split`, `pierce`, `giant`) with crisp silhouettes.
  - Enhance `drawExpressiveEyes()` to support squash/stretch transform cleanly and add subtle white specular highlight.
- **`wheels.ts`:**
  - Redesign `460×166` wheel card (`cardY` inside `y: 256..386` and `y: 1384..1550`) for instant mobile readability:
    - Wheel radius `r = 66`, sector labels `22–26 px` (`'Chakra Petch'`, `700`), using `getContrastInk(style.bg)` so `ATEŞ` on Yellow/Cyan uses dark `#0B1020` ink with crisp readability.
    - Highlight the last landed sector slice for `0.40 s` after trigger; thicker `24 px` top pointer triangle.
    - Right info column: crisp team swatch + name (`26 px`), large **`CEPHANE` / `SALVO` readout (`36–40 px` `JetBrains Mono` bold)**, full-width progress bar (`10 px` tall), larger anti-hoard charge pips, and a **`22 px` pill badge** for `SON: ×2` / `ZORUNLU ATEŞ` (replacing tiny `13 px` text).
- **`renderer.ts`:**
  - **Dynamic Ambient Backdrop & Stage Frame:** Subtle radial gradient behind the arena tinted `12%` toward `presentation.ambientColor` + final-`10 s` / `endgameSurge` crimson-amber arena border pulse (static under `reducedMotion`).
  - **Tactile Grid & `110 ms` Team-Tinted Capture Flash:** In `paintSingleCell()`, add subtle top inner-highlight (`rgba(255,255,255,0.08)`) & bottom inner-shade (`rgba(0,0,0,0.12)`) on team cells, crisp `frontierColor` borders, and replace pure white capture flash with `mixHex(teamColor, '#FFFFFF', 0.48)` decaying over `110 ms`.
  - **High-Contrast Actors:** Balls & RPS units get subtle ground shadow (`rgba(0,0,0,0.35)`), pre-baked glow aura when boosted (`pierce`/`giant`/`underdogBoost`), white `2.5 px` outer ring + `#0D0E11` `2.5 px` inner ring so actors pop clearly over matching tiles, plus ball squash/stretch transform (`ctx.rotate(angle)` → `ctx.scale(sx, sy)`). Core HP badges bumped to `22–26 px` tabular numerals with pulsing warning ring when `hp <= maxHp * 0.35`. Turrets render recoil offset + muzzle flash circle on salvo.
  - **Self-Explanatory Power-Ups:** Render `r = 24` dark badge with rotating dashed team-neutral ring, distinct icon (`24 px`), and dark-stroked micro-label pill below (`BOMBA`, `×2 TOP`, `DELİCİ`, `DEV`).
  - **Single-Source Top Broadcast HUD (`y: 18..244`):**
    - Row 1 (`y: 44`): Mode pill + optional dynamic context tag (`%12 GERİ DÖNÜŞ`, `SON HIZ!`) on left; large `44 px` `JetBrains Mono` `tabular-nums` timer pill on right (switches to crimson/amber + `09.4` tenths under `10 s`).
    - Row 2 (`y: 96..148`): **`52 px` tall 100% stacked domination bar** with delayed ghost-bar layer, subtle `50%` vertical center tick, inline team `%` (`26 px` auto-contrasted ink, hidden when segment `< 11%`), and animated leader crown badge on the winning segment.
    - Row 3 (`y: 168..232`): Compact single-row **2- or 3-column Team Strip** (with `computeRoundedShares()` summing to exact `100%` or RPS unit counts, emblem badge, and `#1` highlight border) — eliminating duplicate bottom-strip team cards for `pong-wars` and `rps-arena`! Lower strip (`y: 1384..1486`) in `pong-wars` / `rps-arena` shows only a clean, high-contrast status/goal pill (`Hedef Hakimiyet: %82` / `Son 2 Grup: Hız +22%` / `GERİ DÖNÜŞ AKTİF!`) kept comfortably above the bottom `480 px` TikTok/Shorts caption margin (`y <= 1460`).
  - **Opening Hook (`<= 0.95 s`), Lead-Change Ribbon & Staged Victory Card:**
    - Opening overlay: translucent dark pill banner centered over upper-mid arena (`KIZIL vs BUZUL`, `4'LÜ ÇARK TOPÇUSU`, `TAŞ · KAĞIT · MAKAS`, `%12 GERİ DÖNÜŞ!`) fading smoothly via `easeOutCubic`.
    - Lead-change ribbon: sleek non-blocking pill (`YENİ LİDER: BUZUL!`) docked just above arena border (`y ≈ 364`) when `LeadTracker` triggers.
    - Victory card: staged `easeOutBack` reveal over `48%` dimmed arena, winner emblem + crown, giant `68 px` hero winner name, animated final `%` breakdown bar + 1 highlight stat (`Süre: 34.2 sn` / `Liderlik Değişimi: 3`), and celebratory winner-color confetti particles.

### E. Dynamic Procedural Audio (`src/audio/soundMap.ts`)

- Upgrade `TerritoryBattleSoundMap`:
  - **Combo Pitch Ladder:** Track `lastCaptureTimeMs` & `comboStep`; consecutive `tile_capture` events within `450 ms` climb `PENTATONIC_MIDI` (`0..10`), resetting after quiet gaps; alternate `'marimba'` and `'bell'` timbre on high combo (`>= 6`) and shift `+12` semitones softly during `endgameSurge`.
  - **Distinct Power-Up Signatures:** Differentiate `bomb` (low punch + chime), `split` (rapid dual rising arpeggio), `pierce` (crisp laser-like sweep via `playLaser()`), and `giant` (deep resonant bell/boom).
  - **Stingers & Countdown:** Add `playLeadChange()` (bright two-note ascending triumph), `playCountdownTick(remSec)` (subtle soft woodblock/tick for final `5..1` seconds), and `blastDuckUntilMs` (`180 ms` suppression of low-tier `tile_capture` after `bomb_blast` or `core_destroyed`).
  - Keep existing cooldowns, `4`-voice batch cap, and mute/headless safety intact.

### F. Dock Refinements & Studio Chrome (`index.html`, `src/ui/controls.ts`, `src/main.ts`)

- **`index.html` & `src/ui/controls.ts`:**
  - Fix `<select>` double-chevron in modern Chromium (`appearance: none; -webkit-appearance: none;` + `select::picker-icon { display: none; }`) and shorten/allow clean flex sizing on `.tb-scenario-select` so `"Taş-Kağıt-Makas Arenası"` reads cleanly or uses clean `text-overflow: ellipsis` without colliding with the chevron (`padding-right: 26px`).
  - Add **`1× / 2×` speed toggle button** in `tb-dock` (`aria-pressed`, `tabular-nums`, syncs bidirectionally with `SET_SPEED` bridge messages and `controls.setSpeed()`).
  - Add **"Temiz Sahne" (Clean Stage)** toggle button in `tb-dock` (`H` keyboard shortcut, hides `.tb-dock` and leaves a subtle `32×32` translucent corner restore button `aria-label="Kontrolleri göster"` with full `:focus-visible` support so creators can record clean `9:16` frames or inspect unobstructed video).
  - Preserve every `MASTER.md` token rule (zero raw hex in CSS, zero emojis, zero `transition: all`, `:focus-visible`, `prefers-reduced-motion`).
- **`src/main.ts`:**
  - Instantiate `PresentationDirector`, wire `hitStopSec` / `slowMoScale` into `requestAnimationFrame` loop (while keeping `window.__TERRITORY_BATTLE_DRIVER__.stepFrame()` purely deterministic), pass `PresentationDirector` into `renderer.render(ctx, state, fx, presentation)`, feed `soundMap.updateClock(state)` for final-5s countdown ticks, and wire `onToggleSpeed` / `cleanStage` dock callbacks.

---

## 4. Strict File Scope

### Create
- `docs/SPECTATOR_UX_PRINCIPLES.md`
- `docs/plans/active/10-territory-battle-ux-polish.md`
- `games/territory-battle/src/render/presentation.ts`
- `games/territory-battle/tests/presentation.test.ts`

### Modify
- `games/territory-battle/scenarios/classic-pong-wars.json`
- `games/territory-battle/scenarios/quad-cannon-wheel.json`
- `games/territory-battle/scenarios/rps-showdown.json`
- `games/territory-battle/scenarios/underdog-comeback.json`
- `games/territory-battle/src/sim/types.ts`
- `games/territory-battle/src/sim/engine.ts`
- `games/territory-battle/src/sim/physics.ts`
- `games/territory-battle/src/sim/scenario.ts`
- `games/territory-battle/src/render/themes.ts`
- `games/territory-battle/src/render/assets.ts`
- `games/territory-battle/src/render/particles.ts`
- `games/territory-battle/src/render/wheels.ts`
- `games/territory-battle/src/render/renderer.ts`
- `games/territory-battle/src/audio/soundMap.ts`
- `games/territory-battle/src/ui/controls.ts`
- `games/territory-battle/src/main.ts`
- `games/territory-battle/index.html`
- `games/territory-battle/tests/mechanics.test.ts`
- `games/territory-battle/tests/determinism.test.ts`
- `docs/NOW.md` (handoff update + plan archive move in Commit 6)

### Do Not Touch
- `packages/core/*`, `packages/audio/*`, `apps/hub/*`
- `games/weapon-ball/*`, `games/block-breaker/*`, `games/ring-escape/*`
- `vite.config.ts`, `tsconfig.json`, `package.json`, `public/*`, `wrangler.jsonc`, `.githooks/*`

---

## 5. Atomic Commit Sequence

Execute sequentially. Run every commit's proof command before checking off `[x]` and committing via Conventional Commits.

- [x] **Commit 1:** `feat(territory-battle): tune pacing, escalation, core reach, CVD palette, and curated seeds`
  - Work: Update `src/sim/types.ts`, `src/sim/engine.ts`, `src/sim/physics.ts`, `src/sim/scenario.ts`, and all 4 presets under `scenarios/*.json` (`pong-wars` late surge + frontier-biased `underdogBoost`, `cannon-wheel` wider `0.39π` sweep + Heavy Shell momentum + `55%` surge, `rps-arena` larger `unitRadius: 19` + `175` speed, CVD-safe `#D946EF` 4th default team, curated deterministic seeds). Update `tests/mechanics.test.ts` & `tests/determinism.test.ts` to assert all 4 presets finish decisively (`<= maxDurationSec`, dramatic durations `20–56 s`, core damage in `quad-cannon-wheel`, underdog breakout in `underdog-comeback`, 100% determinism & boundary compliance).
  - Proof: `npm test -- games/territory-battle && npm run typecheck`

- [x] **Commit 2:** `feat(territory-battle): add presentation director, pooled additive FX, trauma shake, and tests`
  - Work: Create `src/render/presentation.ts` (`computeRoundedShares`, `getContrastInk`, `mixHex`, `LeadTracker`, `PresentationDirector`) and `tests/presentation.test.ts` (largest-remainder always sums to 100%, luminance ink tests, lead hysteresis anti-flicker, time dilation & `reducedMotion` bypass). Upgrade `src/render/particles.ts` to swap-remove pools, `GlowSpriteCache` (zero `shadowBlur`), `FloatingPopup`, WCAG-capped `StageFlash`, and deterministic 1D value-noise `trauma²` + roll camera shake.
  - Proof: `npm test -- games/territory-battle && npm run typecheck`

- [x] **Commit 3:** `feat(territory-battle): overhaul 9:16 broadcast HUD, tactile tiles, wheels, actors, and victory choreography`
  - Work: Update `src/render/themes.ts`, `src/render/assets.ts`, `src/render/wheels.ts`, and `src/render/renderer.ts` (leader-tinted dynamic backdrop, tactile cells + `110 ms` team-tinted flash, double-rimmed glowing balls with squash/stretch, crisp dark-disc RPS units, self-explanatory labeled power-ups, turret recoil + muzzle flash, single-source top domination bar with ghost-bar + crown + exact `100%` rounding, single-row 2/3-col team strip, legible contrast-safe `cannon-wheel` cards, `0.95 s` live opening hook, lead-change ribbon, and staged confetti Victory Card).
  - Proof: `npm run typecheck && npm run build`

- [ ] **Commit 4:** `feat(territory-battle): add dynamic combo audio, power-up signatures, stingers, and ducking`
  - Work: Upgrade `src/audio/soundMap.ts` (combo pentatonic ladder + timbre variation, distinct `bomb`/`split`/`pierce`/`giant` pickup audio, lead-change stinger, final-5s countdown tick, `180 ms` blast ducking) and wire `soundMap` + `PresentationDirector` inside `src/main.ts`.
  - Proof: `npm test -- games/territory-battle && npm run typecheck`

- [ ] **Commit 5:** `feat(territory-battle): add dock speed and clean-stage controls and fix select chrome`
  - Work: Update `index.html`, `src/ui/controls.ts` (`DEFAULT_ADD_TEAM_COLORS` `#D946EF`, `<select>` `::picker-icon` / truncation fix, `1× / 2×` speed toggle, `"Temiz Sahne"` clean-stage mode + `H` shortcut + accessible restore pill), and `src/main.ts` integration.
  - Proof: `npm run verify`

- [ ] **Commit 6:** `docs(territory-battle): complete 12-point browser visual QA, archive plan 10, and refresh handoff`
  - Work: Run `npm run dev` and perform full Browser Visual QA via browser subagent at both Mobile (`390×844` standalone) and Desktop (`1440×900` inside `apps/hub`), verifying all 4 presets opening/mid/climax/victory, `1×/2×` speed toggle, `"Temiz Sahne"` clean stage, Studio drawer (`#D946EF` default, `<select>` single chevron, zero clipping), `prefers-reduced-motion` emulation, `0` console errors, and all 12 Spectator UX Criteria. Move `docs/plans/active/10-territory-battle-ux-polish.md` → `docs/plans/archive/10-territory-battle-ux-polish.md` and refresh `docs/NOW.md` (`< 60 lines`).
  - Proof: `npm run verify` exit code `0` + Browser Visual QA screenshots verified against all 12 criteria with `0` console errors.

---

## 6. Detailed Verification & Testing Matrix

| Layer | Check / Suite | Exact Verification Target |
| :--- | :--- | :--- |
| **Pure Boundary** | `tests/boundary.test.ts` | Zero `window`, `document`, `Canvas`, `AudioContext`, `Math.random`, `Date.now`, `performance.now`, or cross-game imports in `src/sim/` |
| **Determinism** | `tests/determinism.test.ts` | Identical seed + config yields identical final state, grid, and `EventLedger` events across all 3 modes & 4 presets |
| **Sim Mechanics & Pacing** | `tests/mechanics.test.ts` | `2200 px/s` anti-tunneling, anti-axis-lock, `MAX_PROJECTILES <= 160`, anti-hoard forced release, `endgameSurge` activation, core damage in `quad-cannon-wheel`, all 4 presets finish decisively inside `20–56 s` |
| **Storage & Scenario** | `tests/scenario-storage.test.ts` | Normalization, `#D946EF` 4th default, `blob:` URL stripping, JSON round-trip |
| **Presentation Pure Math** | `tests/presentation.test.ts` | `computeRoundedShares` always sums to `100`, `getContrastInk` WCAG thresholds, `LeadTracker` `1.5% / 0.4 s` hysteresis, `PresentationDirector` hit-stop/slow-mo + `reducedMotion` bypass |
| **Full Build & Manifests** | `npm run verify` | `tsc --noEmit` + full Vitest suite + `validate:manifests` + `vite build` exit `0` |
| **Browser Visual QA** | Mobile (`390×844`) & Hub Desktop (`1440×900`) | All 4 presets opening/mid/end, zero `%101` sums, readable wheel/core labels, single `<select>` chevron, `1×/2×` speed, Clean Stage toggle, Studio drawer, `prefers-reduced-motion`, `0` console errors, 12/12 criteria pass |

---

## 7. Pitfalls & Guardrails

- **Never Couple Hit-Stop / Slow-Mo to `src/sim/`:** Pausing simulation ticks inside `engine.ts` would mutate `elapsedSec` and break `stepFrame()` / replay parity. Keep time dilation strictly in `main.ts` + `PresentationDirector`.
- **WCAG 2.3.1 Flash Safety:** Even tinted cell flashes can fatigue eyes if `alpha` is too high; keep `110 ms` cell flash subtle (`48%` white mix, `0.32` alpha) and cap full-stage flashes at `≤ 1 / 500 ms` (`alpha ≤ 0.24`).
- **Canvas Font Performance:** Never call `ctx.shadowBlur` in per-frame actor/particle loops; rely strictly on `GlowSpriteCache` and dark-stroked/pill-backed text.
- **`MASTER.md` CSS Hygiene:** Zero raw hex colors in `index.html` component rules, zero `transition: all`, zero emojis, and preserve `:focus-visible` on the Clean Stage restore pill and all dock buttons.

---

## 8. Fresh-Session Opener

> `docs/NOW.md`, `docs/SPECTATOR_UX_PRINCIPLES.md`, `design-system/2d-basic-games/MASTER.md` ve `docs/plans/active/10-territory-battle-ux-polish.md` dosyalarını oku. Plan 10'daki 6 atomik commit'i sırasıyla, kapsam dışına çıkmadan, her commit'in kanıt komutunu ve tarayıcı görsel QA kontrollerini doğrulayarak uygula.
