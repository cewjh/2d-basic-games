---
name: add-new-game
description: Scaffold a new isolated game under games/<slug>/ wired to @games/core, @games/audio, Vite MPA, and apps/hub.
---

# Add New Game Skill

## Checklist
1. Create `games/<slug>/` (kebab-case `<slug>` matching `manifest.id`).
2. Add `games/<slug>/game.manifest.json` conforming to `@games/core` `GameManifest` and `scripts/validate-manifests.mjs`.
3. Add `games/<slug>/index.html` and `games/<slug>/AGENTS.md` (< 80 lines).
4. Split code into `src/sim/` (pure headless), `src/render/`, `src/audio/`, `src/ui/`, and `src/main.ts` (`GameBridge` via `sendToParent` / `onBridgeMessage`).
5. Add `tests/` (determinism, mechanics, boundary) and verify with `npm run verify` and `npm run dev` in Hub.
6. Confirm any external/asset URLs comply with `public/_headers` CSP (`SAMEORIGIN`, `frame-src 'self'`, `script-src 'self'`) and verify `dist/games/<slug>/index.html` is emitted by `npm run verify`.
