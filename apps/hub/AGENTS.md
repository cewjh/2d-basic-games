# `@games/hub`

Multi-game Vite MPA switcher hosting isolated game `iframe`s via `@games/core` `GameBridge`.

## Rules

- Discover games strictly through `import.meta.glob('../../games/*/game.manifest.json', { eager: true })` and `validateManifest`.
- Never import game runtime code directly into the Hub bundle; communicate exclusively via `sendToGameFrame` and `onBridgeMessage`.
- Preserve a clean empty state when zero valid games exist under `games/`.
- Keep the stage toolbar (`9:16` / `Sığdır`, `Yeniden Başlat`, `Duraklat`/`Devam`, `0.5×`/`1×`/`2×`, `Tam Ekran`) functional on both desktop and narrow viewports.
