# Plan 01: Repo Foundation, Git/CI, AI Harness, Shared Core & Hub Switcher

## 1. Objective & Explicit Non-Goals
- **Goal:** `c:\Users\SEMIH\Desktop\dev\2d-basic-games` altında `cewjh/2d-basic-games` (public) Git/GitHub reposunu, Windows-uyumlu native `.githooks/` ve CI hattını, hiyerarşik AI coding doküman mimarisini (`AGENTS.md`, `docs/`, `.agents/skills/`), ortak çekirdek paketlerini (`@games/core`, `@games/audio`) ve izole `iframe` tabanlı oyun Switcher arayüzünü (`apps/hub`) kurmak.
- **Non-Goals (Bu planda KESİNLİKLE YAPMA):**
  - Weapon Ball Battles oyununu yazma (o Plan 02'nin işidir).
  - Rapier2D, Matter.js, PixiJS, Phaser, Playwright veya FFmpeg kurma.
  - Ücretli veya bulut tabanlı herhangi bir API/anahtar ekleme.
  - Global `C:\Users\SEMIH\.gemini\config\plugins\repo-harness\` dosyalarını düzenleme.

## 2. Environment & Locked Decisions
- **OS & Araçlar:** Windows (PowerShell), `Node v22.12.0`, `npm 10.9.0`, `Git 2.55.0`.
- **GitHub Oluşturma:** `gh` CLI sistemde kurulu değil; repoyu **GitHub MCP** (`create_repository`: `name: "2d-basic-games"`, `private: false`, `autoInit: false`, hesap: `cewjh`) ile oluştur.
- **Repo-Lokal Git Kimliği:** Global config boş olduğu için repo içinde zorunlu ayarla:
  - `git config user.name "Semih"`
  - `git config user.email "cewjh.i@gmail.com"`
- **Public Repo Güvenliği (`.gitignore`):** Telifli/harici logolar, özel senaryolar ve video çıktıları asla repo'ya girmeyecek:
  - `node_modules/`, `dist/`, `.vite/`, `coverage/`, `*.tsbuildinfo`
  - `.env*`, `.DS_Store`, `Thumbs.db`
  - `assets/custom/`, `games/*/scenarios/local/`, `output/`, `renders/`
  - `*.mp4`, `*.mkv`, `*.mov`, `*.webm`
- **Satır Sonu (`.gitattributes`):** Windows'ta hook script'lerinin CRLF yüzünden bozulmaması için:
  - `* text=auto eol=lf`
  - `.githooks/* text eol=lf`

## 3. Ruled Out (Do Not Re-Propose)
- **`pnpm` / `yarn` / `turbo`:** Kurulumda mevcut `npm workspaces` kullanılacak; ekstra paket yöneticisi eklenmeyecek.
- **SPA `mount()/destroy()` Hub Bağlantısı:** Oyunları tek JS bundle'ına gömmek yerine Vite Multi-Page (MPA) + `iframe` + `postMessage` (`GameBridge`) kullanılacak; böylece ileride farklı motor/stack'li oyunlar birbirini veya Hub'ı bozmadan çalışabilecek.
- **Husky / `lint-staged`:** Gereksiz npm bağımlılığı yerine `git config core.hooksPath .githooks` ile native hook + Node script kullanılacak.
- **Tek Parça Devasa `AGENTS.md`:** Context kirliliğini önlemek için root `AGENTS.md` **< 150 satır** tutulacak, prosedürler `.agents/skills/*/SKILL.md` içine konacak.

## 4. Strict File Scope
- **Create:**
  - `.gitignore`, `.gitattributes`, `package.json`, `tsconfig.base.json`, `tsconfig.json`, `vitest.config.ts`, `vite.config.ts`, `index.html`, `README.md`
  - `.githooks/pre-commit`, `.githooks/commit-msg`
  - `.github/workflows/ci.yml`
  - `scripts/setup-hooks.mjs`, `scripts/validate-manifests.mjs`, `scripts/hooks/check-commit-msg.mjs`
  - `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/INVARIANTS.md`
  - `.agents/skills/plan-feature/SKILL.md`, `.agents/skills/git-workflow/SKILL.md`, `.agents/skills/game-testing/SKILL.md`, `.agents/skills/handoff/SKILL.md`, `.agents/skills/add-new-game/SKILL.md`
  - `assets/packs/README.md`, `assets/packs/.gitkeep`
  - `packages/core/package.json`, `packages/core/AGENTS.md`, `packages/core/src/{index,rng,loop,events,manifest,bridge,visual}.ts`, `packages/core/tests/{rng,loop,events,manifest,bridge}.test.ts`
  - `packages/audio/package.json`, `packages/audio/AGENTS.md`, `packages/audio/src/{index,synth}.ts`, `packages/audio/tests/synth.test.ts`
  - `apps/hub/package.json`, `apps/hub/AGENTS.md`, `apps/hub/index.html`, `apps/hub/src/{main,registry,player,styles}.ts` (veya `.css`)
- **Modify (Sadece Commit 6 kapanışında):**
  - `docs/NOW.md`
  - `docs/plans/active/01-repo-foundation.md` → `docs/plans/archive/01-repo-foundation.md` (arşive taşı)
- **Do Not Touch:**
  - `docs/plans/active/02-weapon-ball-mvp.md`

## 5. Exact Technical Contracts & Symbols

### A. Root `package.json` & Workspaces
- `"private": true`, `"type": "module"`, `"workspaces": ["apps/*", "packages/*", "games/*"]`
- DevDependencies: `typescript` (`^5.6.0`), `vite` (`^6.0.0`), `vitest` (`^2.1.0`), `@types/node` (`^22.0.0`)
- Scripts:
  - `"dev": "vite"`
  - `"build": "vite build"`
  - `"typecheck": "tsc --noEmit"`
  - `"test": "vitest run"`
  - `"validate:manifests": "node scripts/validate-manifests.mjs"`
  - `"setup:hooks": "node scripts/setup-hooks.mjs"`
  - `"verify": "npm run typecheck && npm test && npm run validate:manifests && npm run build"`

### B. `vite.config.ts` (MPA Dynamic Entry Discovery)
- `root: '.'`
- `rollupOptions.input`:
  - `main`: `path.resolve(__dirname, 'index.html')` (root `index.html`, doğrudan `/apps/hub/index.html` veya Hub'a yönlendirme/mount sunar)
  - `hub`: `path.resolve(__dirname, 'apps/hub/index.html')`
  - `games/*/index.html` dosyalarını `fs.readdirSync` ile dinamik tara (`games/` boşsa veya yoksa hata vermeden 0 oyun ekle).
- `resolve.alias` ile `@games/core` → `packages/core/src/index.ts`, `@games/audio` → `packages/audio/src/index.ts` eşlemesi hem Vite hem Vitest'te sorunsuz çalışmalı.

### C. `@games/core` (`packages/core/src/`)
1. `rng.ts`:
   - `export interface SeededRng { readonly seed: number; next(): number; range(min: number, max: number): number; int(min: number, maxInclusive: number): number; pick<T>(items: readonly T[]): T; }`
   - `export function createRng(seed: number): SeededRng` (Mulberry32 deterministik PRNG; `items.length === 0` ise açık hata fırlat).
2. `loop.ts`:
   - `export interface FixedStepOptions { hz?: number; maxSubSteps?: number; }`
   - `export class FixedStepClock`: `dt` (`1 / hz`), `tick`, `elapsedSec`, `hitstopRemainingSec`, `triggerHitstop(durationSec)`, `advance(frameDeltaSec, onStep: (dt: number, tick: number) => void): number` (hitstop varken `onStep` dondurur veya hitstop süresi tüketilir; `maxSubSteps` ile spiral-of-death önlenir).
3. `events.ts`:
   - `export interface TimedEvent<T> { tick: number; timeSec: number; payload: T; }`
   - `export class EventLedger<T>`: `record(tick, timeSec, payload)`, `drain(): TimedEvent<T>[]`, `all(): readonly TimedEvent<T>[]`, `clear()`.
4. `manifest.ts`:
   - `export interface GameManifest { id: string; title: string; description: string; engine: string; entry: string; aspectRatio: '9:16' | '16:9' | '1:1' | 'responsive'; tags: string[]; version: string; supportsCustomization: boolean; }`
   - `export function validateManifest(input: unknown): { ok: true; value: GameManifest } | { ok: false; errors: string[] }` (`id` kebab-case kontrolü dahil).
5. `bridge.ts`:
   - `export type HubToGameMessage = { type: 'INIT_SCENARIO'; payload: unknown } | { type: 'PAUSE' } | { type: 'RESUME' } | { type: 'RESET' } | { type: 'SET_SPEED'; speed: number };`
   - `export type GameToHubMessage = { type: 'READY'; gameId: string } | { type: 'STATS_UPDATE'; payload: Record<string, unknown> } | { type: 'MATCH_END'; payload: Record<string, unknown> };`
   - `export function sendToParent(msg: GameToHubMessage, targetOrigin?: string): void`
   - `export function sendToGameFrame(iframe: HTMLIFrameElement, msg: HubToGameMessage, targetOrigin?: string): void`
   - `export function onBridgeMessage<T>(handler: (msg: T) => void): () => void` (güvenli tip kontrolü + cleanup fonksiyonu).
6. `visual.ts`:
   - `export type HpDisplayMode = 'center' | 'badge' | 'ring';`
   - `export interface BallVisualConfig { id: string; label: string; color: string; accentColor?: string; avatarUrl?: string; hpDisplay?: HpDisplayMode; team?: string; }`

### D. `@games/audio` (`packages/audio/src/`)
- `synth.ts`:
  - `export class ProceduralAudio`:
    - Node/headless ortamda (`typeof window === 'undefined'` veya `AudioContext` yoksa) sessizce güvenli no-op çalışır (asla çökmez).
    - Tarayıcıda ilk kullanıcı etkileşiminde `unlock()` ile `AudioContext` başlatır.
    - Metodlar: `setMuted(muted: boolean)`, `isMuted(): boolean`, `playBounce(intensity?: number)`, `playParry(intensity?: number)`, `playHit(intensity?: number)`, `playExplosion(intensity?: number)`, `playPickup()`, `playWheelTick()`, `playWin()`.
    - Tüm zarflar (`GainNode`) click/pop önlemek için `exponentialRampToValueAtTime` kullanır.

### E. `apps/hub` (Ana Switcher)
- `import.meta.glob('../../games/*/game.manifest.json', { eager: true })` ile oyunları otomatik keşfeder ve `validateManifest` ile süzer.
- `games/` altında henüz 0 oyun varken temiz boş durum ekranı gösterir (*"Henüz oyun eklenmedi — games/<slug>/game.manifest.json eklendiğinde otomatik görünür"*).
- Sol/üst listede oyun kartları (arama + tag filtresi), sağda/ortada izole `<iframe sandbox="allow-scripts allow-same-origin" />`.
- Üst araç çubuğu: `9:16 Dikey Çerçeve` / `Sığdır` toggle, `Yeniden Başlat`, `Duraklat/Devam`, hız seçici (`0.5×`, `1×`, `2×`), `Tam Ekran` — tüm kontroller `sendToGameFrame` üzerinden iletişim kurar.

### F. AI Coding Harness Dosyaları
- **Root `AGENTS.md` (<150 satır):** Komutlar, klasör haritası, yasak import sınırları (`packages/*` → `apps/*`/`games/*` yasak; `games/*/src/sim/` → DOM/Canvas/Audio yasak), 2 Aşamalı Planlama + Taze Oturum Token Protokolü, kısa Git & Test kuralları, `docs/` ve `.agents/skills/` linkleri.
- **`docs/ARCHITECTURE.md`:** Mermaid `flowchart TD` ile Hub ↔ `iframe` (`GameBridge`) ↔ `games/*` ve `packages/core` / `packages/audio` bağımlılık yönü.
- **`docs/INVARIANTS.md`:** 1) Headless simülasyon saflığı, 2) Seed determinizmi, 3) 9:16 dikey sahne hazır oluşu, 4) Opsiyonel kişiselleştirme kuralı, 5) Public repo `.gitignore` disiplini.
- **Modül `AGENTS.md` (<60 satır, root tekrarsız):** `packages/core/AGENTS.md`, `packages/audio/AGENTS.md`, `apps/hub/AGENTS.md`.
- **5 On-Demand Skill (`.agents/skills/`):** `plan-feature`, `git-workflow`, `game-testing`, `handoff`, `add-new-game` (her biri kısa, net YAML frontmatter + adım adım checklist).

## 6. Atomic Commit Sequence
- [x] **Commit 1:** `chore(repo): initialize workspace tooling, gitignore, and github remote`
  - İş: `git init -b main`, lokal `user.name`/`user.email`, `.gitignore`, `.gitattributes`, `README.md`, `package.json`, `tsconfig.base.json`, `tsconfig.json`, `vitest.config.ts`, `vite.config.ts`, `npm install`, GitHub MCP ile public `cewjh/2d-basic-games` oluştur + `git remote add origin`.
  - Kanıt: `git status && git remote -v && npx tsc --version`
- [x] **Commit 2:** `chore(hooks): add native git hooks, manifest validator, and ci workflow`
  - İş: `.githooks/pre-commit`, `.githooks/commit-msg`, `scripts/hooks/check-commit-msg.mjs`, `scripts/validate-manifests.mjs`, `scripts/setup-hooks.mjs`, `.github/workflows/ci.yml`, `npm run setup:hooks` çalıştır.
  - Kanıt: `npm run validate:manifests` ve `check-commit-msg.mjs` geçerli/geçersiz mesaj testi.
- [x] **Commit 3:** `docs(agents): add hierarchical AGENTS.md, architecture docs, and on-demand skills`
  - İş: Root `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/INVARIANTS.md`, 5 `.agents/skills/*/SKILL.md`, `assets/packs/README.md`, `assets/packs/.gitkeep`.
  - Kanıt: Root `AGENTS.md` satır sayısının `< 150` olduğunu doğrula.
- [ ] **Commit 4:** `feat(core): add deterministic rng, fixed-step clock, event ledger, and game bridge`
  - İş: `packages/core/*`, `packages/core/AGENTS.md`, tüm unit testler (`rng`, `loop`, `events`, `manifest`, `bridge`).
  - Kanıt: `npm test -- packages/core`
- [ ] **Commit 5:** `feat(audio): add procedural web audio synthesizer with headless fallback`
  - İş: `packages/audio/*`, `packages/audio/AGENTS.md`, `packages/audio/tests/synth.test.ts` (headless no-op + mute state testleri).
  - Kanıt: `npm test -- packages/audio`
- [ ] **Commit 6:** `feat(hub): add multi-game iframe switcher hub and archive plan 1`
  - İş: `apps/hub/*`, `apps/hub/AGENTS.md`, root `index.html`, `npm run verify` tam geçiş, `npm run dev` ile Hub'ın hatasız açıldığını doğrula (HTTP 200 / tarayıcı kontrolü), bu planı `docs/plans/archive/01-repo-foundation.md` altına taşı, `docs/NOW.md` güncelle (<60 satır), commit + `git push -u origin main`.
  - Kanıt: `npm run verify` exit code 0 + `git log -n 6 --oneline`.

## 7. Pitfalls & Windows Guardrails
- **Windows CRLF Hook Hatası:** `.githooks/*` dosyaları mutlaka LF olmalı (`.gitattributes` ile garanti et).
- **Vite MPA Windows Yolları:** `rollupOptions.input` key'leri ve `import.meta.glob` path'leri `/` ayırıcısı bekler; `path.resolve` sonrası key'leri normalize et.
- **Boş `games/` Klasörü:** Plan 1 sonunda `games/` henüz boş olacak; `validate-manifests.mjs`, `vite.config.ts` ve `apps/hub/src/registry.ts` `games/` yokken veya boşken 0 hatayla çalışmalı.
- **Git Push Kimlik Doğrulama:** `git push -u origin main` sırasında credential hatası alırsan kimlik bilgisini zorlama, kullanıcıya bildir.

## 8. Fresh-Session Opener (Yeni Oturuma Kopyala)
> `docs/NOW.md` ve `docs/plans/active/01-repo-foundation.md` dosyalarını oku. Sadece plandaki dosya kapsamı içinde kalarak Commit 1'den Commit 6'ya kadar sırayla uygula, her commit öncesi kanıt komutlarını çalıştırıp checkbox'ları işaretle. İş bitince Plan 1'i arşivleyip `docs/NOW.md` üzerinden Plan 2 için handoff ver.
