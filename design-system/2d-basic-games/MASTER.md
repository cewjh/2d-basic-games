# Design System Contract — `2d-basic-games`

- **Aesthetic Direction:** **Minimal Arcade Stage** — clean, game-first 9:16 vertical stage and restrained dark controls without developer telemetry, debug badges, or cockpit clutter.
- **Applies To:** `apps/hub` and UI chrome around all games under `games/*`.

---

## 1. Three-Layer Token Architecture

Every UI stylesheet MUST consume semantic/component CSS variables (`tokens.css`) instead of raw hex literals in component rules.

### Layer 1 — Primitive Tokens

| Role | Token | Value | Contrast / Notes |
| :--- | :--- | :--- | :--- |
| Carbon Base | `--raw-carbon-950` | `#0D0E11` | Main canvas background |
| Carbon Surface | `--raw-carbon-900` | `#14161B` | Sidebar rail & top transport bar |
| Carbon Elevated | `--raw-carbon-850` | `#1B1E26` | Cards, segmented trays, controls |
| Carbon Hover | `--raw-carbon-800` | `#232732` | Interactive hover surface |
| Carbon Border | `--raw-carbon-700` | `#2E3342` | Hairline dividers |
| Ink Primary | `--raw-ink-100` | `#F3F4F6` | Primary labels & headings (`>15:1` on carbon) |
| Ink Secondary | `--raw-ink-300` | `#A4ACB9` | Descriptions & metadata (`>7.2:1`, WCAG AAA) |
| Ink Muted | `--raw-ink-500` | `#7A8294` | Secondary hints (`>4.6:1`, WCAG AA) |
| Signal Primary | `--raw-signal-500` | `#FF4D2E` | Arcade Vermilion — primary selection & active focus |
| Signal Pressed | `--raw-signal-600` | `#E03E21` | Pressed / active accent |
| Telemetry Amber | `--raw-amber-500` | `#F59E0B` | Active speed / pickup indicator |
| Live Emerald | `--raw-emerald-500` | `#10B981` | Positive / match-complete accent |

### Layer 2 & 3 — Semantic & Component Tokens

- `--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--bg-hover`
- `--border-subtle`, `--border-strong`
- `--text-primary`, `--text-secondary`, `--text-muted`
- `--accent-primary`, `--accent-primary-tint`, `--accent-telemetry`, `--status-live`, `--focus-ring`
- `--rail-width: 304px`, `--toolbar-height: 56px`, `--control-height: 36px`, `--bezel-radius: 20px`

---

## 2. Typography Contract

- **Display / Headings (`--font-display`):** `'Chakra Petch', sans-serif` (weights `600`, `700`) — crisp geometric arcade personality.
- **UI Body & Controls (`--font-sans`):** `'Plus Jakarta Sans', system-ui, sans-serif` (weights `400`, `500`, `600`) — full Turkish glyph support without falling back to generic `Inter`.
- **Numeric Readouts (`--font-mono`):** `'JetBrains Mono', ui-monospace, monospace` (weights `400`, `500`, `700`) — always pair timers/HP/scores with `font-variant-numeric: tabular-nums`.
- **Scale & Line Length:** Keep descriptions under 80 characters per line (`min-w-0`, `line-clamp-2`, or `truncate` inside flex/grid items).

---

## 3. Minimal Arcade Stage, Layout & Iconography

- **4/8px Rhythm:** Use `--space-1` (`4px`) through `--space-8` (`32px`) strictly.
- **Game-First Frame:** Center a clean `9:16` frame (`monitor-bezel`) without corner registration ticks, technical header strips (`9:16 • v0.1.0`), `Canlı simülasyon` connection pills, or bottom keyboard-shortcut bars. Keep keyboard shortcuts active without cluttering the stage.
- **Single-Row Desktop Toolbar:** Hub playback controls (`Duraklat`, `Sıfırla`, `0.5× / 1× / 2×`, `9:16 / Sığdır`, `Tam Ekran`) sit on one horizontal row on desktop. Hide search/tag filters in the rail when `<= 1` game exists.
- **Progressive Disclosure in Game Settings:** Default to compact player-facing controls (e.g., team bar + single-row roster); place per-item fine-tuning (`Detay`) and expert parameters (`Seed`, pixel bounds, JSON import/export) inside collapsed panels (`Gelişmiş Ayarlar`).
- **Clean Player-Facing Turkish Copy:** Never surface developer jargon (`120 Hz DETERMINISTIC`, `SEED #`, `FIXED LOADOUT`, `Lead Changes`, `Vite MPA · iframe`) on the main game viewport.
- **Vector-Only Icons:** Inline SVG icons (`viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.75"`). Never use emojis (`🎮`, `🚀`, `⚙️`) for UI controls. Decorative icons beside text MUST carry `aria-hidden="true"`.

---

## 4. Anti-Slop Prohibitions

1. **NO** generic `#0b0f17` / `#0f172a` + `#38bdf8` or purple/indigo SaaS gradients.
2. **NO** `Inter` font defaults, ALL-CAPS eyebrow labels above every heading, or decorative `01 / 02` sequence badges on non-sequential content.
3. **NO** `transition: all` — list animated properties explicitly (`transform`, `opacity`, `background-color`, `border-color`).
4. **NO** `outline: none` without a `>= 2px` high-contrast `:focus-visible` ring (`outline-offset: 2px`).
5. **NO** `<div onclick>` or clickable `<span>` — use native `<button>` and `<a>`.

---

## 5. Pre-Delivery Accessibility & Polish Gate

- [ ] `color-scheme: dark` and `<meta name="theme-color" content="#0D0E11">` present.
- [ ] Skip link (`Sahneye atla`) targets main stage; keyboard tab order matches visual layout.
- [ ] Active toggles expose `aria-pressed`; validation/status banners expose `role="alert"` / `role="status"`.
- [ ] Touch controls have `touch-action: manipulation` and comfortable hit targets (`>= 36px` desktop, `>= 40px` touch).
- [ ] `@media (prefers-reduced-motion: reduce)` disables non-essential transitions.
- [ ] Verified visually at both desktop (`1440×900`) and narrow mobile (`390×844` / `375px`) with `0` console errors.
