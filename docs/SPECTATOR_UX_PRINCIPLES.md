# Spectator UX Principles — `2d-basic-games`

Shared design, pacing, readability, game feel, and audio standards for **watch-only 9:16 (`1080×1920`) deterministic auto-simulations** (YouTube Shorts, TikTok, Instagram Reels). Applies across `games/*` alongside [`design-system/2d-basic-games/MASTER.md`](../design-system/2d-basic-games/MASTER.md).

---

## 1. Short-Form 9:16 Retention & Narrative (Jo-Ha-Kyu)

- **1–3 s Scroll-Stop Hook:** Open on live motion from frame `0` (zero blank/static splash screens). Overlay at most a `≤1.0 s` translucent VS/hook prompt (`"KIZIL vs BUZUL"`, `"%12 GERİ DÖNÜŞ!"`) without hiding the active arena.
- **Target Duration & Loopability:** Aim for **`28–50 s`** per match (never pad dead time). End with a clean, screenshot-worthy **`2.0–3.0 s` victory hold** and zero outro clutter so clips loop cleanly.
- **Cross-Platform 9:16 Safe Zones (`1080×1920`):**
  - Keep primary HUD, hook text, timers, and winner banners clear of platform overlays: top `~220–288 px`, bottom `~480–672 px` (captions/controls), and lower-right `~164–195 px` (`x > 885`, action rail).
  - Keep critical telemetry and winner cards inside the clean central/upper stage envelope so phones (`~390 px` wide, `0.361×` scale) never clip scores.
- **Jo-Ha-Kyu Dramatic Arc:**
  1. **Opening (`0–15%`):** Instant visual rule clarity + side-picking hook.
  2. **Early Contests (`15–40%`):** First momentum push + counter-punch (`2–4` lead changes target across the match).
  3. **Escalation Twist (`40–70%`):** Visible inflection (power-up surge, multiplier jackpot, speed ramp, or 4→2 elimination).
  4. **Climax / Near-Miss (`70–92%`):** Final-10s urgency (`endgameSurge`) and close frontier swings (never an infinite stalemate).
  5. **Decisive Payoff (`92–100%`):** Highlighted final blow + unified victory summary.

---

## 2. Spectator Game Feel ("Juice") & Event Hierarchy (`T0–T4`)

- **Goldilocks Principle (Kao 2020):** Moderate-to-high tiered feedback outperforms both zero FX and continuous extreme VFX. *"If everything is bright and shaking, nothing feels important."*
- **Presentation-Only Time & Camera Invariant:** Hit-stop, slow-motion, punch/finish zoom, and camera trauma MUST live strictly in the presentation/render layer—never inside `src/sim/`—and headless `stepFrame()` must bypass time dilation so seed determinism holds bit-for-bit.

| Tier | Trigger Examples | Time & Camera | VFX & Feedback Budget |
| :--- | :--- | :--- | :--- |
| **T0 — Ambient** *(10–80×/s)* | Single tile flip, bounce, wheel tick | None (`0 ms`, `0` shake) | `90–120 ms` **team-tinted** cell flash (`48%` white mix, not raw `#FFF`), light squash/stretch (`0.86×1.16`), `1–2` sparks |
| **T1 — Tactical** *(1–5×/s)* | Power-up spawn/pickup, wheel `×2`/`+3`, turret salvo, RPS convert | Trauma `+0.10–0.16`, turret recoil `4–6 px` | Pre-baked glow pulse, `6–12` additive sparks, `easeOutBack` floating world callout (`×2!`, `DELİCİ!`) |
| **T2 — Major Swing** *(every 3–8 s)* | Bomb blast, heavy shell core hit, multi-tile cascade | Hit-stop `65–95 ms` (cooldown `1.2 s`), trauma `+0.38–0.50` (`±1.2°` roll), `1.04×` punch zoom | `150 ms` fuse telegraph if applicable, accurate-radius dual shockwave, `20–32` additive particles, delayed HUD ghost-bar |
| **T3 — Turning Point** *(1–3×/match)* | Lead change (`≥1.5%` hysteresis), comeback surge, final-10s shift | Trauma `+0.45`, `1.06×` subtle focus pulse | Crown transfer (`easeOutBack`), non-blocking top ribbon (`YENİ LİDER!`), team-tinted ambient backdrop shift |
| **T4 — Climax / KO** *(1–3×/match)* | Core destroyed, faction wiped, match-winning strike | Hit-stop `150–190 ms` → `0.24×` slow-mo (`550–650 ms`) + `1.16×` finish zoom on impact | Single WCAG-safe stage flash, multi-ring burst + confetti in winner colors, staged unified Victory Card |

- **Canvas 2D Performance & WCAG 2.3.1 Safety:**
  - Zero per-frame `shadowBlur`: pre-bake radial glow sprites per team color once on load/change.
  - Use fixed swap-remove object pools for particles, shockwaves, and floating popups; batch additive `'lighter'` particles in one pass.
  - Cap full-stage flashes at `≤ 1 / 500 ms` with `alpha ≤ 0.24` (well under WCAG `3/s`) and disable shake, zoom, roll, and flashes under `prefers-reduced-motion`.

---

## 3. Visual Readability, Colorblind Safety & Mobile Typography

- **Cognitive Cap & Single-Source HUD:** Track `≤ 4` primary HUD chunks (`mode + timer`, `100% stacked domination bar`, `compact team strip/wheels`). Never duplicate the same percentage in two stacked places.
- **Exact Rounding & Zero-Jitter Numbers:** Use **largest-remainder rounding** (`computeRoundedShares`) so displayed team percentages always sum to `100%`, pair all live counters with `tabular-nums`, and apply lead-change hysteresis (`≥1.5%` lead AND `≥400 ms` hold after `t >= 3.0 s`).
- **Mobile Font-Size Floor (`1080×1920` → `390 px` phone = `0.361×`):**
  - Primary HUD numbers, percentages, and timer: `≥ 40–48 px` (`14.4–17.3 CSS px` on phone).
  - Compact secondary badges / wheel slices: `≥ 24–28 px` bold (`8.7–10.1 CSS px` on phone — never `12–16 px`!).
  - Event banners & Victory hero titles: `≥ 72–140 px` bold/black with dark pill backing or `strokeText` (`lineJoin = 'round'`) drawn *before* `fillText`.
- **Colorblind (CVD) & Figure-Ground Contrast:**
  - Never pair `#FF4D2E` + `#10B981` as colliding default opponents; use **#D946EF (Eflatun)** as the 4th default team color alongside `#FF4D2E`, `#38BDF8`, and `#FACC15`.
  - Compute text ink dynamically via luminance (`#0B1020` dark ink on bright fills like `#FACC15`, `#38BDF8`, `#D946EF`; `#F3F4F6` on dark surfaces).
  - Pair every team color with a distinct geometric emblem and give moving actors a dark drop shadow + crisp white/dark double rim so they never vanish over same-colored territory.

---

## 4. Dynamic Procedural Audio & Muted Resilience

- **Combo Pitch Ladder & Anti-Fatigue:** Step captures up a pentatonic scale on rapid streaks (`<450 ms` gap), reset cleanly after pauses, alternate soft `'marimba'`/`'bell'` timbres on surge, and enforce per-event cooldowns + batch voice caps.
- **Event Signatures & Ducking:** Give each power-up (`bomb`, `split`, `pierce`, `giant`), lead change, and final-10s countdown tick a distinct sonic cue; temporarily duck low-tier capture chatter for `~180 ms` after `bomb_blast` or `core_destroyed`.
- **Standalone Muted Clarity & Headroom:** Keep master output headroom-safe (`-14 LUFS / -1 dBTP` target via compressor + trim) and ensure 100% of game rules and events read clearly with audio muted.

---

## 5. 12-Point Spectator UX Audit Checklist

1. **3-Second Rule & Team Clarity:** Mode, teams, win goal, and leader understood in `<3 s` without reading a manual.
2. **1-Second Leader Read:** At any random mid-match frame, #1 team and lead margin read in `<1 s`.
3. **Single-Source Zero-Drift HUD:** No duplicate metrics, percentages sum to `100%`, `tabular-nums` prevents digit jitter.
4. **Mobile Typography & Contrast:** All critical canvas labels readable on `390 px` phone (`≥4.5:1` / `≥3:1` large contrast; dark ink on bright fills).
5. **CVD & Figure-Ground Separation:** Color + emblem redundancy; moving balls/units pop clearly against own territory.
6. **9:16 Safe-Zone Alignment:** Scores, wheels, and victory cards clear platform UI and balanced without dead voids.
7. **Self-Explanatory Mechanics:** Power-ups and wheel results explain themselves before and upon trigger.
8. **T0–T4 Juice Balance:** Routine actions stay light; swings, bombs, and lead changes feel weighty without obscuring the board.
9. **Dramatic Pacing & Decisive Finish:** Matches resolve cleanly in `~28–55 s` with mid/late escalation instead of passive timeouts.
10. **Climax & Shareable Victory:** Final hit has slow-mo/zoom payoff and a staged, uncluttered victory summary.
11. **Audio Hierarchy & Silent Play:** Dynamic combo/event cues without ear fatigue; zero loss of clarity when muted.
12. **Accessibility & Design System:** WCAG flash ceiling (`≤3/s`), `prefers-reduced-motion` support, `0` console errors, full `MASTER.md` compliance.
