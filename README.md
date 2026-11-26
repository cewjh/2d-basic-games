# 2d-basic-games

Modular 2D games playground monorepo built with TypeScript, Vite MPA, Vitest, deterministic headless simulation core (`@games/core`), procedural Web Audio (`@games/audio`), and an isolated `iframe` Hub switcher (`apps/hub`).

## Quickstart

```sh
npm install
npm run setup:hooks
npm run dev
```

## Scripts

- `npm run dev` — Start Vite dev server (opens Hub switcher)
- `npm run build` — Build all MPA entries (`index.html`, `apps/hub`, `games/*`)
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run Vitest unit tests
- `npm run validate:manifests` — Validate `games/*/game.manifest.json`
- `npm run setup:hooks` — Configure native `.githooks/` (`core.hooksPath`)
- `npm run verify` — Run `typecheck`, `test`, `validate:manifests`, and `build`

## Documentation

- [AGENTS.md](./AGENTS.md) — Agent rules, boundaries, and workflows
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Monorepo & Hub-iframe architecture
- [docs/INVARIANTS.md](./docs/INVARIANTS.md) — Core engineering invariants
- [docs/NOW.md](./docs/NOW.md) — Current milestone and handoff status
