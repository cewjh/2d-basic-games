# Plan 04 — Minimal Arcade UI/UX Overhaul (`Hub` + `Weapon Ball`)

- **Status:** Active (Awaiting Implementation Approval)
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
- **Create:** `docs/plans/active/04-minimal-arcade-ui-overhaul.md`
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
  - `apps/hub/src/player.ts`: Remove `.bridge-status` (`Canlı simülasyon`, `Bağlı`, `Sinyal bekleniyor`), `.bezel-tick` corners, `.bezel-header`, and `.shortcut-strip`. Keep `READY` speed sync and single-row toolbar (`Duraklat`, `Sıfırla`, `0.5× / 1× / 2×`, `9:16 / Sığdır`, `Tam Ekran`).
  - `apps/hub/src/main.ts`: Remove `İzole Arcade Switcher` subtitle and `rail-footer`; hide search & tag bar when `allGames.length <= 1`; simplify game cards to title + 2-line description (remove `9:16` ratio badge and tag chips).
  - `apps/hub/src/styles.css`: Remove unused telemetry/chrome styles, enforce desktop single-row `.hub-toolbar` (`flex-wrap: nowrap` on desktop, `wrap` on mobile), preserve `tokens.css` variables.
  - `games/weapon-ball/game.manifest.json`: Simplify description to `"Silahlı top arenası — 8 silah, takım savaşı ve özel modlar."`.
  - **Proof:** `npm run typecheck && npm test && npm run validate:manifests`

- [ ] **Commit 2:** `refactor(weapon-ball): simplify canvas HUD, team score bar, and fighter cards`
  - `games/weapon-ball/src/render/renderer.ts`:
    - `drawTopHud`: Compact card (`y = 64..260`, height `196px`) showing Scenario Name + optional `KUTU` pill + Timer on row 1, legible team scores above the bar (`● Team A 300` — `● Team B 296` for `<= 4` teams) on row 2, and clean `22px` HP balance bar on row 3. Remove `120 Hz DETERMINISTIC`, `SEED #...`, `Lead Changes`, `Zero-G Arena`, `FIXED LOADOUT`, `CUSTOM`, and `ALIVE`.
    - `drawBottomStats`: Neutral card borders (`#262B36`) with color reserved for team left strip, ball swatch, and mini HP bar; avoid repeating weapon name when `f.label === weaponSpec.name`.
    - 100% Turkish strings (`MAÇ BİTTİ`, `SÜRE`, `Hasar`, `Blok`, `Ok`, `Zehir`, `Hız`, `Alan`).
  - **Proof:** `npm run typecheck && npm test -- games/weapon-ball`

- [ ] **Commit 3:** `refactor(weapon-ball): streamline settings studio to 2 clean tabs and fix select polish`
  - `games/weapon-ball/src/ui/controls.ts`:
    - Drawer title: `Ayarlar`. Two tabs: `Kadro & Takımlar` (default) and `Oyun Ayarları`.
    - `Kadro & Takımlar`: Top compact team bar (quick presets `Tekli`, `2 Takım`, `Boss` + single-line team rows + `+ Takım`), bottom compact single-line fighter rows (`[Renk] [Ad] [Silah] [Takım] [Detay] [Sil]`) with single-open `expandedFighterId` details (`Max HP`, `Boyut`, `HP Görünümü`, `Avatar`).
    - `Oyun Ayarları`: Core controls (`Mod Adı` + `Yeni` / `Kopyala`, `Silah Modu`, `Yerçekimi` / `Daralan Arena`, `Hız`) + closed `<details class="wb-advanced">` (`Gelişmiş Ayarlar`: `Seed`, arena sizes, `Daralma Hızı`, `Süre Limiti`, `JSON İndir` / `JSON Yükle`).
    - Footer: Preset shows `Başlat` + `Özel Kaydet`; custom shows `Kaydet & Başlat` + `Sil` (if saved).
  - `games/weapon-ball/index.html`: Fix `.wb-select` vertical alignment (`appearance: none`, inline SVG chevron, `line-height: 1.2`), add thin dark scrollbar, and style `.wb-fighter-row`, `.wb-fighter-detail`, and `.wb-advanced` strictly with semantic CSS variables (`:focus-visible`, `prefers-reduced-motion`, zero `transition: all`).
  - **Proof:** `npm run verify`

- [ ] **Commit 4:** `docs(design): align MASTER.md with minimal arcade UI and archive Plan 04`
  - Browser Visual QA at `1440×900` (Hub) and `390×844` (Weapon Ball direct): `0` console errors, single-row Hub toolbar, vertically centered `<select>` text, 5–6 visible fighter rows, collapsed `Gelişmiş Ayarlar`, and persistent custom mode save/reload.
  - Update `design-system/2d-basic-games/MASTER.md` to codify Minimal Arcade Stage rules.
  - Archive this plan to `docs/plans/archive/04-minimal-arcade-ui-overhaul.md` and update `docs/NOW.md`.
  - **Proof:** `npm run verify`

---

## 5. Impact & Side-Effect Audit
- **Simulation & Determinism:** `src/sim/*` untouched → all 47 tests and replay determinism stay green.
- **Hub Multi-Game Future:** Hiding search/tag filters when `allGames.length <= 1` keeps `registry.ts` ready so filters reappear automatically when `03-block-breaker` is added.
- **Accessibility:** Skip link, `role="tablist"`, `aria-selected`, `aria-pressed`, `role="alert"`, `:focus-visible`, and `prefers-reduced-motion` remain compliant.

## 6. Fresh-Session Opener
> `docs/NOW.md` ve `docs/plans/active/04-minimal-arcade-ui-overhaul.md` dosyalarını oku. Kalan commit'leri sırayla uygula, `npm run verify` ve `1440×900` + `390×844` tarayıcı görsel QA ile doğrula.
