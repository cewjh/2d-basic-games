# Plan 02: Weapon Ball Battles MVP (`games/weapon-ball`)

## 1. Objective & Explicit Non-Goals
- **Goal:** Plan 01 altyapısı (`@games/core`, `@games/audio`, `apps/hub`) üzerine ilk oyunumuz olan **Weapon Ball Battles**'ı (`games/weapon-ball/`) inşa etmek: 120 Hz deterministik headless fizik & dövüş motoru, 8 mekanikçe farklı silah, `fixed`/`pickup` + opsiyonel deterministik `introWheel` çarkı, 4 oyun modu, 9:16 Canvas 2D renderer + görsel juice, **opsiyonel** top kişiselleştirme (logo/renk/HP rozeti), prosedürel ses ve tam test kapsamı.
- **Non-Goals (Bu planda KESİNLİKLE YAPMA):**
  - Playwright/FFmpeg video export veya otomatik AI video edit pipeline'ı (sonraki faz; sadece `main.ts` içinde ileride kullanılacak temiz `step/render` kancası hazır bırakılır).
  - Rapier2D, Matter.js, Box2D veya PixiJS ekleme.
  - Telifli takım logolarını/görsellerini repoya commit etme (örnekler prosedürel SVG/Canvas veya `.gitignore` altındaki `assets/custom/` kullanır; UI üzerinden kullanıcı kendi dosyasını `ObjectURL` ile yükleyebilir).
  - Diğer oyunları (`block-breaker`, `ring-escape`, `territory-battle`) başlatma.

## 2. Prerequisites & Locked Decisions
- **Önkoşul:** Plan 01 tamamlanmış ve arşivlenmiş olmalı (`packages/core`, `packages/audio`, `apps/hub`, `npm run verify` çalışıyor olmalı).
- **Mantıksal Sahne:** `1080×1920` (9:16 dikey). Standalone tarayıcıda ve Hub `iframe`'i içinde orantılı sığar.
- **Headless Simülasyon Saflığı:** `games/weapon-ball/src/sim/` içinde sıfır DOM, sıfır `Canvas`, sıfır `AudioContext`, sıfır `Math.random()`, sıfır `Date.now()` (`@games/core`'un `createRng` ve `FixedStepClock` yapılarını kullan).
- **Silah Edinme Modu (`weaponMode` + `introWheel`):**
  - `weaponMode: 'fixed'`: Dövüşçüler senaryoda yazan silahla başlar.
  - `weaponMode: 'pickup'`: Dövüşçüler silahsız (`unarmed`) başlar; arenada deterministik aralıklarla silah kutuları çıkar, ilk dokunan silahı kuşanır.
  - `introWheel: boolean`: `true` ise maç öncesi ~2.5 saniyelik deterministik çark fazı (`intro_wheel`) oynar ve `seed` üzerinden dövüşçülere silah dağıtır (sabit savaş fiziğini karmaşıklaştırmaz).
- **Opsiyonel Kişiselleştirme:** Varsayılan toplar resimsiz çalışır (temiz takım/silah rengi + ortada kalın HP sayısı + prosedürel silah). İsteğe bağlı olarak JSON'dan `avatarUrl` veya UI'dan sürükle-bırak resim verilirse otomatik daire maskesi (`ctx.clip()`) uygulanır ve HP konumu okunabilirlik için otomatik `badge` (alt kenar rozeti) veya `ring` (can halkası) moduna geçer.

## 3. Ruled Out (Do Not Re-Propose)
- **Matter.js / Rapier2D / Box2D:** Kinematik dönen silahlar, anlık yön çeviren parry, global hitstop donması ve sönmeyen arcade sekme genel amaçlı fizik motorlarıyla çakışır. ~300 satırlık saf TS solver tam kontrol, 0 WASM yükü ve Node'da saniyede yüzlerce headless maç hızı verir.
- **PixiJS / WebGL:** Canvas 2D 9:16 sahne + glow/trail/parçacık için fazlasıyla yeterli ve headless QA/video adımına çok daha sade bağlanır.
- **Statik Ses Dosyaları:** Tüm sesler `@games/audio` `ProceduralAudio` + `EventLedger` üzerinden anlık sentezlenecek.

## 4. Exact Weapon Roster (8 Mechanically Distinct Weapons)

| ID | Renk | Tür | Temel Hasar / Hız | Vuruş Başına Scaling | Özel Mekanik |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `sword` | `#FF6464` | Melee | Dmg: `4`, Spin: `3.4 rad/s` | `+1` Damage / hit | Güçlendikçe kılıç aurası/kızıllığı artar. |
| `dagger` | `#22C55E` | Melee | Dmg: `2`, Spin: `5.5 rad/s` | `+1.8 rad/s` Spin / hit | Yakın menzil; vuruş yaptıkça hızlanan kıyma makinesi. |
| `spear` | `#06B6D4` | Melee | Dmg: `3`, Spin: `3.0 rad/s` | `+0.5` Dmg & `+8px` Reach / hit | Uzun menzilli dürtme ve alan kontrolü. |
| `shield` | `#D97706` | Reflect | Dmg: `0` (gövde), Spin: `2.4 rad/s` | `+0.12 rad` Arc Width / body-touch | Gövdeye dokundukça genişler. Düşman silahını/mermisini **rakibe yansıtır** ve rakibin scaling'ini engeller. |
| `scythe` | `#A855F7` | Melee/DoT | Dmg: `3`, Spin: `3.1 rad/s` | `+1` Poison stack / hit | Rakibe her saniye işleyen biriken zehir (DoT) bırakır. |
| `bow` | `#EAB308` | Ranged | Arrow Dmg: `2`, Fire: `1.0s` | `+1` Arrow per volley / hit | Periyodik ok salvosu + hafif geri tepme; oklar duvarda yok olur, melee/shield ile saptırılabilir. |
| `staff` | `#3B82F6` | Ranged AoE | Blast Dmg: `3`, Fire: `1.25s` | `+0.5` Dmg & `+10px` Blast Radius / hit | Alev topu atar; duvar/hedefte AoE patlama yapar. |
| `unarmed` | `#CBD5E1` | Contact | Speed-scaled (`min 2`) | `+45 px/s` MaxSpeed & `+0.5` cap / hit | Silahı yok (parry yapamaz). Duvara her çarpmada hızlanır; hızıyla orantılı gövde hasarı vurur. |

## 5. Exact Combat, Arena & Scenario Rules
- **Maç Durum Makinesi:** `intro_wheel` (opsiyonel, `2.5s`) → `countdown` (`0.8s`) → `fighting` → `finished` (`winnerId | winnerTeam`, `durationSec`, `leadChanges`, `statsPerFighter`).
- **Arena Geometrisi (`1080×1920` içinde):** Kare dövüş arenası (`~920×920` merkezlenmiş; üstte maç başlığı/mod/süre, altta HP/stat çubukları ve kontrol alanı).
  - `gravityEnabled`: `1v1` modunda `true`, `Battle Royale` / `Teamfight` / `Boss Raid` modlarında `false` (veya senaryo config'inden okunur).
  - `shrinkRate`: `Battle Royale` modunda her elemeden sonra (veya zamanla) arena duvarları güvenli minimum boyuta (`380px`) daralır.
  - Minimum hız tabanı (`minSpeed`) + deterministik anti-eksen kilidi (tam dikey/yatay sekmede sıkışmayı önleyen küçük açısal sapma).
- **Parry & Çarpışma Kuralları:**
  - **Silah vs Silah (Parry):** Her iki silah yönü (`spinDir *= -1`) ters döner, toplar birbirinden itilir, `50ms` hitstop tetiklenir, `parry` eventi yazılır.
  - **Silah vs Gövde (Hit):** Çiftler arası `160ms` i-frame cooldown kontrolü vardır (tek temasta anında ölümü önler). Hasar düşülür, `55ms` hitstop + knockback + silah scaling çalışır, `hit` eventi yazılır.
  - **Mermi Güvenliği:** Hızlı oklar/kısa bıçaklar için segment-daire (swept) kesişim kontrolü kullan; `shield` yansıtmalarında sonsuz yansıtma döngüsünü önlemek için `reflectedCount <= 4` sınırı koy.
- **Hazır Senaryolar (`games/weapon-ball/scenarios/`):**
  1. `1v1-classic.json`: Sword vs Dagger, 100 HP, gravity ON, `fixed`.
  2. `battle-royale-8.json`: 8 silah, 260 HP, gravity OFF, `shrinkArena: true`, `fixed`.
  3. `teamfight-2v2.json`: Team A (Sword + Bow) vs Team B (Shield + Scythe), 150 HP.
  4. `boss-raid.json`: 3 challenger vs 1 Giga Boss (500 HP, 1.6× radius).

## 6. Strict File Scope
- **Create:**
  - `games/weapon-ball/AGENTS.md` (<80 satır, modül kuralları ve yeni silah ekleme rehberi)
  - `games/weapon-ball/game.manifest.json` (`id: "weapon-ball"`, `entry: "/games/weapon-ball/index.html"`, `aspectRatio: "9:16"`, `supportsCustomization: true`)
  - `games/weapon-ball/index.html`
  - `games/weapon-ball/scenarios/{1v1-classic,battle-royale-8,teamfight-2v2,boss-raid}.json`
  - `games/weapon-ball/src/sim/{types,weapons,physics,engine,index}.ts`
  - `games/weapon-ball/src/render/{assets,particles,renderer}.ts`
  - `games/weapon-ball/src/audio/soundMap.ts`
  - `games/weapon-ball/src/ui/controls.ts`
  - `games/weapon-ball/src/main.ts`
  - `games/weapon-ball/tests/{determinism,mechanics,boundary}.test.ts`
- **Reference Only (Gerekmedikçe düzenleme):**
  - `packages/core/src/*`, `packages/audio/src/*`, `apps/hub/src/*`, `vite.config.ts`
- **Modify (Sadece Commit 6 kapanışında):**
  - `docs/NOW.md`
  - `docs/plans/active/02-weapon-ball-mvp.md` → `docs/plans/archive/02-weapon-ball-mvp.md`

## 7. Atomic Commit Sequence
- [x] **Commit 1:** `feat(weapon-ball): scaffold game manifest, module AGENTS.md, and scenario configs`
  - İş: `game.manifest.json`, `games/weapon-ball/AGENTS.md`, `index.html`, `src/sim/types.ts`, 4 hazır JSON senaryosu.
  - Kanıt: `npm run validate:manifests` ve `npm run typecheck`
- [x] **Commit 2:** `feat(weapon-ball): implement headless 120hz physics solver and 8-weapon combat engine`
  - İş: `src/sim/weapons.ts`, `src/sim/physics.ts`, `src/sim/engine.ts`, `src/sim/index.ts` (8 silah, parry, hitstop, i-frames, mermi/AoE/zehir, shrink arena).
  - Kanıt: `npm run typecheck`
- [x] **Commit 3:** `feat(weapon-ball): add pickup mode, deterministic intro wheel, and match summary`
  - İş: `pickup` arena silah spawn/alma mantığı, deterministik `intro_wheel` fazı, `MatchSummary` (`winner`, `leadChanges`, hasar/parry istatistikleri).
  - Kanıt: `npm run typecheck`
- [x] **Commit 4:** `test(weapon-ball): add determinism, combat mechanics, no-hang, and headless-boundary tests`
  - İş: `tests/determinism.test.ts` (aynı seed = birebir aynı final state + eventLog), `tests/mechanics.test.ts` (parry, i-frame, 8 silah scaling, shield reflect, pickup, introWheel, max-duration no-hang), `tests/boundary.test.ts` (`src/sim/` içinde `window`/`document`/`Canvas`/`AudioContext`/`Math.random`/`Date.now` olmadığını doğrular).
  - Kanıt: `npm test -- games/weapon-ball`
- [x] **Commit 5:** `feat(weapon-ball): implement 9:16 canvas renderer, visual juice, and optional avatar customization`
  - İş: `src/render/assets.ts` (opsiyonel `avatarUrl` + kullanıcı görsel yükleme önbelleği), `src/render/particles.ts`, `src/render/renderer.ts` (9:16 arena, intro çark animasyonu, trail, kıvılcım, white hit flash, screen shake, floating damage, varsayılan ortada HP + avatar varsa daire kırpma + `badge/ring` HP).
  - Kanıt: `npm run typecheck && npm run build`
- [x] **Commit 6:** `feat(weapon-ball): wire procedural audio, control ui, hub bridge, and archive plan 2`
  - İş: `src/audio/soundMap.ts`, `src/ui/controls.ts` (mod/senaryo seçici, `fixed`/`pickup` + `introWheel` toggle, seed, opsiyonel dövüşçü renk/isim/resim özelleştirme, oynat/duraklat/hız/reset), `src/main.ts` (`GameBridge` + gelecek video export için temiz deterministik `stepFrame` kancası), tam `npm run verify`, tarayıcıda Hub üzerinden canlı 9:16 görsel QA, Plan 2'yi `docs/plans/archive/02-weapon-ball-mvp.md` altına taşı ve `docs/NOW.md` güncelle.
  - Kanıt: `npm run verify` exit code 0 + tarayıcı konsolunda 0 hata.

## 8. Verification & Visual QA Checklist
- **Otomatik Doğrulama:** `npm run verify` (`typecheck` + tüm `vitest` testleri + `validate:manifests` + `vite build`).
- **Tarayıcı Görsel QA:** `npm run dev` açıp Hub'dan **Weapon Ball Battles**'ı seç:
  1. 9:16 dikey çerçeve ve alt/üst HUD taşmadan sığıyor mu?
  2. Resimsiz varsayılan topta HP ortada net okunuyor mu?
  3. Opsiyonel resim yüklendiğinde daireye düzgün kırpılıp `badge/ring` HP net görünüyor mu?
  4. `1v1-classic`, `battle-royale-8`, `pickup` ve `introWheel` akıcı çalışıyor mu, console error 0 mı?

## 9. Pitfalls to Avoid
- **Tunneling:** Hızlı oklar ve hızlı dönen Dagger için segment-daire kesişimi kullan.
- **Sonsuz Shield Yansıtma:** İki Shield karşılıklı mermi sektirirse `reflectedCount > 4` olduğunda mermiyi sönümle.
- **RNG / Zaman Sızıntısı:** `src/sim/` içinde `Math.random()` veya `Date.now()` olursa determinizm kırılır (`boundary.test.ts` bunu yakalamalı).
- **Asset Lisansı:** Harici özel resimleri asla `games/weapon-ball/` içine commit etme; test için sadece kodla üretilen SVG/Canvas data URL kullan.

## 10. Fresh-Session Opener (Yeni Oturuma Kopyala)
> `docs/NOW.md` ve `docs/plans/active/02-weapon-ball-mvp.md` dosyalarını oku. Sadece plandaki dosya kapsamı içinde kalarak Commit 1'den Commit 6'ya kadar sırayla uygula, her commit öncesi kanıt komutlarını çalıştırıp checkbox'ları işaretle. İş bitince görsel QA'yı doğrula, Plan 2'yi arşivleyip `docs/NOW.md` üzerinden handoff ver.
