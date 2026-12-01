# NOW — 2d-basic-games

- **Last updated:** 2026-12-01
- **Current milestone:** Plan 09 (Cloudflare Workers Static Assets & CI/CD) completed & archived. **Active Plan 10 (`Territory Battle — Spectator UX, Visual Polish & Pacing Overhaul`)** is documented and awaiting execution approval.

## Active Plan & Next Steps
- **Active Plan:** [`docs/plans/active/10-territory-battle-ux-polish.md`](./plans/active/10-territory-battle-ux-polish.md) (6 atomic commits covering sim pacing & curated seeds, presentation director & pooled additive FX, broadcast 9:16 HUD/wheels/victory choreography, dynamic combo audio, dock `1×/2×` + Clean Stage controls, and 12-point Browser Visual QA).
- **Shared Standard:** [`docs/SPECTATOR_UX_PRINCIPLES.md`](./SPECTATOR_UX_PRINCIPLES.md) — cross-game 9:16 watch-only retention, T0–T4 game feel, CVD/readability, and audio rules.
- **Next Action:** Upon user approval of Plan 10, execute Commit 1 (`feat(territory-battle): tune pacing, escalation, core reach, CVD palette, and curated seeds`) through Commit 6 sequentially.

## Locked Project Decisions
- **Git & Repo:** Public GitHub `cewjh/2d-basic-games`; repo-local identity `Semih <cewjh.i@gmail.com>`; custom/copyrighted assets, local scenarios, and video renders stay in `.gitignore`.
- **Stack:** Node `v22.12.0`, npm `10.9.0`, TypeScript (strict), Vite MPA (`npm workspaces`), Vitest, native `.githooks/`, GitHub Actions CI.
- **Cloudflare Edge & Deployment:** Assets-only Worker `2d-basic-games` (`wrangler.jsonc`: `./dist`, `auto-trailing-slash`, `404-page`) at `https://2d-basic-games.cewjh-i.workers.dev`; `public/_headers` enforces `X-Frame-Options: SAMEORIGIN` and iframe-safe CSP; Cloudflare Workers Builds CI/CD active (`npm run verify` + `npx wrangler deploy`).
- **Multi-Game Architecture:** `1 game = 1 isolated folder` under `games/<slug>/` with `game.manifest.json`, hosted by `apps/hub` via isolated `iframe` + `GameBridge` (`postMessage`).
- **Watch-Only Spectator UX Standard:** `9:16` (`1080×1920`) games follow `docs/SPECTATOR_UX_PRINCIPLES.md` and `design-system/2d-basic-games/MASTER.md` with presentation-only juice (zero `src/sim/` determinism breakage), CVD-safe `#D946EF` 4th team palette, and `100%` largest-remainder share rounding.

## Open Questions
- Awaiting user approval to begin Plan 10 execution (Commit 1–6).

## Fresh-Session Opener
> `docs/NOW.md`, `docs/SPECTATOR_UX_PRINCIPLES.md`, `design-system/2d-basic-games/MASTER.md` ve `docs/plans/active/10-territory-battle-ux-polish.md` dosyalarını oku. Plan 10'daki 6 atomik commit'i sırasıyla, kapsam dışına çıkmadan ve her commit'in kanıt komutunu doğrulayarak uygula.

## Standing Context (Read Only When Needed)
- Architecture & Invariants: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) | [`docs/INVARIANTS.md`](./INVARIANTS.md)
- Archived Plans: [`09-cloudflare-workers-deployment.md`](./plans/archive/09-cloudflare-workers-deployment.md) | [`08-territory-battle.md`](./plans/archive/08-territory-battle.md) | [`07-custom-audio-studio.md`](./plans/archive/07-custom-audio-studio.md) | [`06-ring-escape.md`](./plans/archive/06-ring-escape.md) | [`05-block-breaker.md`](./plans/archive/05-block-breaker.md) | [`04-minimal-arcade-ui-overhaul.md`](./plans/archive/04-minimal-arcade-ui-overhaul.md) | [`03-weapon-ball-custom-modes-teams.md`](./plans/archive/03-weapon-ball-custom-modes-teams.md) | [`02-weapon-ball-mvp.md`](./plans/archive/02-weapon-ball-mvp.md) | [`01-repo-foundation.md`](./plans/archive/01-repo-foundation.md)
