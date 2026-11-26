# `@games/hub`

Multi-game Vite MPA switcher hosting isolated game `iframe`s via `@games/core` `GameBridge`.

## Rules

- Discover games strictly through `import.meta.glob('../../games/*/game.manifest.json', { eager: true })` and `validateManifest`.
- Never import game runtime code directly into the Hub bundle; communicate exclusively via `sendToGameFrame` and `onBridgeMessage`.
- Follow [`design-system/2d-basic-games/MASTER.md`](../../design-system/2d-basic-games/MASTER.md): consume 3-layer tokens from `src/tokens.css`, use inline SVG icons from `src/icons.ts` (zero emojis), and keep raw hex values out of `src/styles.css`.
- Preserve keyboard shortcuts (`/`, `Space`, `R`, `1`/`2`/`3`, `V`, `F`), `:focus-visible` outlines, `aria-pressed` / `aria-live` semantics, and a single clear Standby Signal state when 0 games exist.
- Keep the transport bar (`9:16` / `Sığdır`, `Duraklat`/`Devam`, `Yeniden Başlat`, `0.5×`/`1×`/`2×`, `Tam Ekran`) functional across desktop (`1440px`) and mobile (`375px`).
