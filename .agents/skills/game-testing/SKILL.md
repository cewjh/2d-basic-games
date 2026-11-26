---
name: game-testing
description: Verify game simulation determinism, combat/mechanics invariants, headless purity boundaries, and browser visual QA.
---

# Game Testing Skill

## Checklist
1. **Determinism test:** Run two simulations with identical `seed` + config and assert identical final state and `EventLedger` events.
2. **Boundary test:** Scan `games/<slug>/src/sim/` to assert zero occurrences of `window`, `document`, `HTMLCanvasElement`, `AudioContext`, `Math.random`, or `Date.now`.
3. **Mechanics & No-Hang tests:** Verify core game rules and assert matches terminate within bounded max ticks/duration.
4. **Full suite:** Run `npm run verify` (`typecheck`, `vitest run`, `validate:manifests`, `vite build`).
5. **Visual QA (for UI/game changes):** Start `npm run dev`, open Hub, confirm zero console errors and clean 9:16 stage framing.
