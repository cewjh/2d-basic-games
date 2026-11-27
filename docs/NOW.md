# NOW — 2d-basic-games

- **Last updated:** 2026-11-27
- **Current milestone:** Plan 06 (`06-ring-escape`) complete & archived; 3 isolated games live in Hub (`Weapon Ball Battles`, `Block Breaker Race`, `Rotating Ring Escape`).

## Next, in Order
1. **Plan Next Milestone (NOW):** Draft an atomic plan under `docs/plans/active/` for either:
   - **Custom Music / MIDI Studio** (`.mid` parser, audio-to-MIDI / SoundFonts across `@games/audio` & `games/ring-escape/`), OR
   - **Plan 07 (`07-territory-battle`)** — next 9:16 deterministic game under `games/territory-battle/`.
2. **Future (Out of Scope Until Planned):** Headless Playwright + FFmpeg automated 9:16 video export pipeline using `__WEAPON_BALL_DRIVER__`, `__BLOCK_BREAKER_DRIVER__`, and `__RING_ESCAPE_DRIVER__`.

## Fresh-Session Opener (Copy to Next Session)
> `docs/NOW.md`, `docs/ARCHITECTURE.md` ve `docs/INVARIANTS.md` dosyalarını oku. Sıradaki kilometre taşını (Custom Music / MIDI Studio veya `07-territory-battle`) belirleyip `plan-feature` skill'ine göre `docs/plans/active/` altında atomik bir uygulama planı hazırla; onay sonrası sıfır kapsam kaymasıyla uygula.

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Weapon Ball (`games/weapon-ball/`):** `120 Hz` headless physics, 8 weapons, 4 presets + 2-tab Minimal Arcade Studio, `9:16` Canvas 2D, optional circular `avatarUrl` + `badge`/`ring` HP, and `window.__WEAPON_BALL_DRIVER__`.
- **Block Breaker Race (`games/block-breaker/`):** `120 Hz` adaptive-substep Circle-AABB & ramp physics, 8 abilities + Fusion, 3 layouts, 4 presets, 2-tab Studio (`bb_custom_scenarios_v1`), and `window.__BLOCK_BREAKER_DRIVER__`.
- **Rotating Ring Escape (`games/ring-escape/`):** `120 Hz` adaptive-substep thick-arc & rounded gap-lip physics, `escape`/`race`/`elimination` × `classic`/`grow`/`turbo`/`split`, 4 presets, 4 themes, 5 MIDI note sequences via compressor-guarded `@games/audio` (`marimba`/`bell`/`synth`), 2-tab Studio (`re_custom_scenarios_v1`), and `window.__RING_ESCAPE_DRIVER__`.

## Open Questions
- None.

## Standing Context (Read Only When Needed)
- Archived Ring Escape Plan: [`docs/plans/archive/06-ring-escape.md`](./plans/archive/06-ring-escape.md)
- Archived Block Breaker Race Plan: [`docs/plans/archive/05-block-breaker.md`](./plans/archive/05-block-breaker.md)
- Archived Minimal Arcade UI Overhaul Plan: [`docs/plans/archive/04-minimal-arcade-ui-overhaul.md`](./plans/archive/04-minimal-arcade-ui-overhaul.md)
- Archived Weapon Ball Custom Modes & Teams Plan: [`docs/plans/archive/03-weapon-ball-custom-modes-teams.md`](./plans/archive/03-weapon-ball-custom-modes-teams.md)
- Archived Weapon Ball Plan: [`docs/plans/archive/02-weapon-ball-mvp.md`](./plans/archive/02-weapon-ball-mvp.md)
- Archived Repo & Hub Plan: [`docs/plans/archive/01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
