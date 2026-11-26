# `@games/core`

Shared deterministic simulation primitives, manifest validation, visual config types, and Hub ↔ iframe `GameBridge`.

## Rules

- Keep `rng.ts`, `loop.ts`, `events.ts`, `manifest.ts`, and `visual.ts` 100% pure (zero DOM/Canvas/Audio dependencies).
- Only `bridge.ts` interacts with `window.postMessage` and must safely no-op in headless Node environments (`typeof window === 'undefined'`).
- Never import from `apps/*` or `games/*`.
- Re-export all public APIs from `src/index.ts`.

## Test

```sh
npm test -- packages/core
```
