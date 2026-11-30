# Architecture — `2d-basic-games`

## Monorepo & Runtime Topology

```mermaid
flowchart TD
    Root["index.html / apps/hub/index.html"] --> Hub["apps/hub (Vite MPA Switcher)"]
    Hub -->|"import.meta.glob games/*/game.manifest.json"| Registry["Hub Registry (validateManifest)"]
    Hub <-->|"postMessage (GameBridge)"| Frame["Isolated iframe (sandbox=allow-scripts allow-same-origin)"]
    Frame --> Game["games/<slug>/index.html"]
    Hub --> Core["@games/core"]
    Game --> Core
    Game --> Audio["@games/audio"]
```

## Key Design Decisions

1. **Vite Multi-Page App (MPA) + Isolated `iframe`:**
   - `vite.config.ts` serves `index.html`, `apps/hub/index.html`, and dynamically discovers `games/*/index.html`.
   - `apps/hub` never imports game runtime modules directly; it reads `games/*/game.manifest.json` metadata and mounts the chosen game in an isolated `iframe` communicating via `GameBridge` (`postMessage`).
2. **Strict Package Dependency Direction:**
   - `packages/core` and `packages/audio` are leaf dependencies. Neither may import from `apps/*` or `games/*`.
   - Each game under `games/<slug>/` is isolated and may only depend on `@games/core` and `@games/audio`.
3. **Simulation vs. Presentation Layering (Inside Every Game):**
   - `src/sim/` — Pure, deterministic TypeScript simulation (`createRng`, `FixedStepClock`, `EventLedger`). Zero DOM, Canvas, or Web Audio dependencies. Runs natively in Vitest `node` environment.
   - `src/render/` — Canvas 2D / visual presentation consuming simulation snapshots.
   - `src/audio/` — Maps `EventLedger` events to `@games/audio` `ProceduralAudio` calls.
   - `src/ui/` & `src/main.ts` — Local controls, `GameBridge` wiring, and `requestAnimationFrame` driver.

## Edge Delivery & CI/CD Topology

```mermaid
flowchart LR
    Git["GitHub (main / PR)"] -->|"Workers Builds"| CI["npm run verify + npx wrangler deploy"]
    CI -->|"Static Assets (no main script)"| Edge["Cloudflare Edge (2d-basic-games.cewjh-i.workers.dev)"]
    Edge -->|"public/_headers + _redirects + 404.html"| Client["Browser (0 Worker CPU invocations)"]
```

- **Static-Only Hosting (`wrangler.jsonc`):** Serves `./dist` directly from Cloudflare Workers Static Assets (`html_handling: "auto-trailing-slash"`, `not_found_handling: "404-page"`) with zero Worker CPU invocations.
- **Edge Policy (`public/`):** `public/_headers` sets immutable caching for `/assets/*`, `must-revalidate` for HTML routes, `X-Frame-Options: SAMEORIGIN`, and iframe-safe CSP; `public/_redirects` canonicalizes `/apps/hub` to `/`.
