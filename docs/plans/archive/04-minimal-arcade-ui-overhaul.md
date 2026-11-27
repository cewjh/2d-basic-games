# Plan 04 — Minimal Arcade UI/UX Overhaul (`Hub` + `Weapon Ball`)

- **Status:** Archived (Completed 2026-11-27)
- **Scope:** `apps/hub/` and `games/weapon-ball/` presentation/UI + `design-system/2d-basic-games/MASTER.md`

---

## 1. Objective & Explicit Non-Goals
- **Objective:** Strip technical/telemetry clutter from both the Hub shell and Weapon Ball UI/HUD, align all player-facing copy to clean Turkish, reduce the Weapon Ball settings drawer to 2 focused tabs with progressive disclosure (`Detay` per fighter + collapsible `Gelişmiş Ayarlar`), and fix `<select>` vertical text alignment & scrollbar polish.
- **Non-Goals:**
  - Do NOT modify `packages/core/*`, `packages/audio/*`, `games/weapon-ball/src/sim/*`, `games/weapon-ball/src/audio/*`, `games/weapon-ball/scenarios/*.json`, or `vite.config.ts`.
  - Do NOT remove any existing gameplay or customization capabilities (team builder, 2–12 fighters, `localStorage` custom mode persistence, JSON import/export).

---

## 2. Locked Decisions & Ruled-Out Alternatives
1. **Minimal Arcade Stage over Broadcast Telemetry:** Remove `Canlı simülasyon` status pill, corner registration ticks, technical header strip (`9:16 · v0.1.0`), shortcut footer, `120 Hz DETERMINISTIC`, `SEED #...`, and `Lead Changes` from the default viewport. Keep keyboard shortcuts and `GameBridge` speed sync functional under the hood.
2. **Progressive Disclosure in Settings:** Show only `Kadro & Takımlar` (compact single-row fighter list + inline team bar) and `Oyun Ayarları` (core match rules) by default; tuck `Max HP`, `Boyut`, `HP Görünümü`, `Avatar` inside per-fighter `Detay` and `Seed` / arena px / `JSON` inside closed `<details class="wb-advanced">`.
3. **Zero Simulation Touch:** Keep `ARENA_CENTER_Y = 840` and all `src/sim/*` files untouched so all 47 existing tests and seed determinism remain 100% intact.

---

## 3. Strict File Scope
- **Create:** `docs/plans/active/04-minimal-arcade-ui-overhaul.md` (archived to `docs/plans/archive/04-minimal-arcade-ui-overhaul.md`)
- **Modify:**
  - `apps/hub/src/player.ts`, `apps/hub/src/main.ts`, `apps/hub/src/styles.css`
  - `games/weapon-ball/game.manifest.json`
  - `games/weapon-ball/src/render/renderer.ts`
  - `games/weapon-ball/src/ui/controls.ts`, `games/weapon-ball/index.html`
  - `design-system/2d-basic-games/MASTER.md`
  - `docs/NOW.md`
- **Do Not Touch:** `packages/*`, `games/weapon-ball/src/sim/*`, `games/weapon-ball/src/audio/*`, `games/weapon-ball/scenarios/*.json`, `vite.config.ts`.

---

## 4. Exact Technical Contracts & Atomic Commit Sequence

- [x] **Commit 1:** `refactor(hub): strip telemetry chrome for minimal single-row game stage`
  - Proof: `npm run typecheck && npm test && npm run validate:manifests`

- [x] **Commit 2:** `refactor(weapon-ball): simplify canvas HUD, team score bar, and fighter cards`
  - Proof: `npm run typecheck && npm test -- games/weapon-ball`

- [x] **Commit 3:** `refactor(weapon-ball): streamline settings studio to 2 clean tabs and fix select polish`
  - Proof: `npm run verify`

- [x] **Commit 4:** `docs(design): align MASTER.md with minimal arcade UI and archive Plan 04`
  - Proof: Browser Visual QA (`1440×900` Hub + `390×844` mobile Weapon Ball, `0` console errors) + `npm run verify`

---

## 5. Impact & Side-Effect Audit
- **Simulation & Determinism:** `src/sim/*` untouched → all 47 tests and replay determinism stay green.
- **Hub Multi-Game Future:** Hiding search/tag filters when `allGames.length <= 1` keeps `registry.ts` ready so filters reappear automatically when `03-block-breaker` is added.
- **Accessibility:** Skip link, `role="tablist"`, `aria-selected`, `aria-pressed`, `role="alert"`, `:focus-visible`, and `prefers-reduced-motion` remain compliant.
