# Core Engineering Invariants

Every change in this repository MUST preserve the following 5 invariants:

1. **Headless Simulation Purity**
   - `games/*/src/sim/` must remain 100% pure TypeScript with zero references to `window`, `document`, `Canvas`, `AudioContext`, `Math.random()`, or `Date.now()`.
   - Simulations must run deterministically inside Node (`vitest` default `node` environment).

2. **Seed Determinism**
   - Given the same numeric `seed` and scenario configuration, running the simulation must produce the exact same final state and `EventLedger` sequence across runs.
   - Always use `createRng(seed)` and `FixedStepClock` from `@games/core`.

3. **9:16 Vertical Stage Readiness**
   - Games targeting vertical video/mobile (`aspectRatio: "9:16"`) must use a fixed logical coordinate space (e.g., `1080x1920`) and scale proportionally without clipping HUD elements both standalone and inside the Hub `iframe`.

4. **Optional Personalization Rule**
   - Every game must look complete and readable out of the box using procedural shapes/colors/labels with zero external copyrighted assets.
   - Custom avatars, team colors, or badges (`BallVisualConfig.avatarUrl`, `hpDisplay`) must remain strictly optional enhancements.

5. **Public Repo `.gitignore` Discipline**
   - Never commit copyrighted logos/images, private scenarios, or rendered media (`assets/custom/`, `games/*/scenarios/local/`, `output/`, `renders/`, `*.mp4`, `*.mkv`, `*.mov`, `*.webm`).
   - Only license-safe or procedural assets may be committed under `assets/packs/`.
