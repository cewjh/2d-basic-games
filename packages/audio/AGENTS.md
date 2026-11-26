# `@games/audio`

Procedural Web Audio synthesizer with safe headless Node fallback.

## Rules

- Every method must safely no-op when `window` or `AudioContext` is unavailable.
- Always use `exponentialRampToValueAtTime` (with a positive floor like `0.0001`) on `GainNode` envelopes to prevent audio clicks/pops.
- Never import from `apps/*` or `games/*`.

## Test

```sh
npm test -- packages/audio
```
