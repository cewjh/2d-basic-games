# Plan 07: Custom Audio Studio (Client-Side MP3/Audio Slicer & Flow)

- **Status:** Active (Ready for Fresh-Session Execution)
- **Scope:** Zero-dependency client-side audio DSP/slicer/IndexedDB engine in `packages/audio/` + Minimal Arcade Custom Audio Studio UI & playback integration in `games/ring-escape/` + final handoff docs (`docs/NOW.md`, archive plan)

---

## 1. Objective & Explicit Non-Goals

- **Goal:** Let players drop any browser-decodable audio file (`.mp3`, `.wav`, `.m4a`, `.aac`, `.flac`, `.ogg`, `.webm`) directly into `games/ring-escape/` without external converters, servers, or npm bloat:
  - Decode locally via native Web Audio `AudioContext.decodeAudioData()` (with clean Turkish error reporting for unsupported OS/Safari container codecs such as `.ogg`).
  - Analyze mono PCM in pure TypeScript using a **Radix-2 FFT Spectral Flux Onset Detector** + **Zero-Crossing Snap** + **Waveform Peak Builder** (`< 100 ms` for typical 30–60s clips, zero WASM/AI overhead).
  - Support two bounce-driven playback engines through `@games/audio`'s shared `DynamicsCompressorNode`:
    1. **`onset` (Vuruş Dilimi):** Advances sequentially through detected zero-crossing-snapped onset slices with click-free `5 ms` attack / `35 ms` release envelopes and smart voice capping (`<= 2` concurrent custom voices).
    2. **`flow` (Akış Kapısı):** Advances a continuous playhead cursor inside `[trimStartSec, trimEndSec]` by `flowStepMs` (`120..420 ms`, default `240 ms`) on every bounce with `25 ms` smooth crossfade overlap and clean wrap-around, creating viral bounce-gated song flow.
  - Provide a Minimal Arcade `Özel Müzik (MP3)` panel inside `games/ring-escape/` (HiDPI Canvas 2D waveform + onset tick overlay, trim start/end controls, `Hassasiyet` / `Adım (ms)` sliders, `Önizle` 3-hit audition button) conforming strictly to `design-system/2d-basic-games/MASTER.md`.
  - Persist uploaded tracks locally in IndexedDB (`2d_basic_games_audio_v1`, max `25 MB` per track, max `12` tracks) while keeping `ScenarioConfig` / `localStorage` (`re_custom_scenarios_v1`) limited to metadata (`customAudioId?: string`), falling back gracefully to `melodyId` if a referenced track is missing.
- **Explicit Non-Goals (DO NOT DO in this plan):**
  - Do NOT install or use `@spotify/basic-pitch`, TensorFlow.js, ONNX, Demucs, `essentia.js`, `aubiojs`, `@tonejs/midi`, `smplr`, `spessasynth_lib`, or ANY new npm package.
  - Do NOT implement `.mid` parsing or `.sf2` SoundFont synthesis.
  - Do NOT build backend upload servers or commit any `.mp3`/`.wav`/binary audio files into the repository (unit tests MUST synthesize deterministic PCM waveforms in memory).
  - Do NOT modify `packages/core/*`, `apps/hub/*`, `games/weapon-ball/*`, `games/block-breaker/*`, `vite.config.ts`, `tsconfig.json`, `package.json`, or `.githooks/*`.

---

## 2. Locked Decisions & Ruled-Out Alternatives

1. **Pure-TS Radix-2 FFT Spectral Flux + Zero-Crossing Snap (Ruled Out: `essentia.js` AGPL-3, `aubiojs` GPL-3, `@spotify/basic-pitch` TF.js, `demucs-onnx` 166 MB):**
   - Full-mix songs (Pop, Rap, Phonk, EDM, Anime OST) contain drums, bass, vocals, and chords simultaneously — AI Audio-to-MIDI produces noisy notes on full mixes and adds multi-MB TF.js/ONNX payloads, while `essentia.js`/`aubiojs` carry AGPL-3/GPL-3 license friction.
   - A focused ~220-line pure-TS Radix-2 Cooley-Tukey FFT + Hann window + half-wave rectified Spectral Flux + adaptive local moving-average peak picker runs in `< 100 ms`, carries zero license/bundle overhead, and delivers crisp rhythmic slices on any genre.
2. **Native `AudioContext.decodeAudioData()` Multi-Format Input & `ArrayBuffer` Copy Guard:**
   - Accepts `audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.webm` cleanly using the browser's built-in media decoders.
   - **Critical Web Audio pitfall:** `decodeAudioData(arrayBuffer)` detaches/neuters the passed `ArrayBuffer`. Always store the original `Uint8Array`/`ArrayBuffer` in IndexedDB *first* and pass `rawBytes.slice(0)` to `decodeAudioData()` so decoding never destroys the persisted bytes!
   - Wrap `decodeAudioData` in `try/catch` to catch `EncodingError` / `DOMException` (e.g., `.ogg` on iOS/macOS Safari) and return a clear Turkish message recommending MP3, M4A, or WAV.
3. **Dual Bounce Playback Modes (`onset` & `flow`) Sharing Master `DynamicsCompressorNode`:**
   - `ProceduralAudio` exposes `getContext(): AudioContext | null` and `getMasterOutputNode(): AudioNode | null` (or lazily creates via `ensureReadyContext()`), so `CustomAudioPlayer` shares the exact same `AudioContext` and `-14 dB` master compressor guard as `playNote`/`playRingBreak`.
   - `CustomAudioPlayer` enforces `<= 2` active `AudioBufferSourceNode` voices (gracefully ramping out the oldest voice over `18 ms` when choked) so fast `split` chaos or rapid rattling never causes clipping or muddiness.
4. **IndexedDB Track Store (`2d_basic_games_audio_v1`) + Metadata-Only Scenario Binding:**
   - `localStorage` (`~5 MB` limit, UTF-16 string only) cannot hold audio binaries. Store `{ id, name, mimeType, byteLength, durationSec, sampleRate, rawBytes, peaks, onsetsSec, mode, sensitivity, flowStepMs, trimStartSec, trimEndSec, createdAt }` in IndexedDB (`tracks` object store).
   - `ScenarioConfig` adds ONLY `customAudioId?: string`. Exporting/sharing scenario JSON stays tiny and copyright-safe; if a loaded scenario points to a deleted/unknown `customAudioId`, `RingEscapeSoundMap` seamlessly falls back to `melodyId` (`ode-to-joy`, `pentatonic`, etc.) with zero errors.
5. **Headless Purity & Future Video Export Handoff:**
   - `games/ring-escape/src/sim/` stays 100% pure TypeScript (`tests/boundary.test.ts` continues to enforce zero DOM/Audio/`Math.random`/`Date.now`).
   - All bounce timestamps remain recorded in `@games/core` `EventLedger` (`timeSec`), ensuring future Playwright + FFmpeg video export can render both built-in synth notes and custom audio slices offline via `OfflineAudioContext`.

---

## 3. Exact DSP, Playback, Storage & UI Specifications

### A. Pure-TS Onset & Waveform DSP (`packages/audio/src/onset.ts`)

- **`mixDownToMono(channels: readonly Float32Array[]): Float32Array`:**
  - Averages multi-channel PCM into a single `Float32Array` (returns empty `Float32Array(0)` if empty/0-length).
- **`computeSpectralFlux(mono: Float32Array, options?: { fftSize?: number; hopSize?: number }): Float32Array`:**
  - Defaults: `fftSize = 1024` (power of 2 clamped `256..4096`), `hopSize = 512`.
  - Applies Hann window `0.5 * (1 - cos(2πn / (N - 1)))`, computes in-place iterative Radix-2 FFT magnitudes `|X_t(k)|` for bins `0..N/2`, and calculates half-wave rectified flux `Σ max(0, |X_t(k)| - |X_{t-1}(k)|)`.
- **`findNearestZeroCrossing(mono: Float32Array, targetSample: number, searchRadiusSamples = 128): number`:**
  - Scans `[targetSample - radius, targetSample + radius]` within bounds for the nearest sign-change crossing (or minimum `|sample|` fallback if silent/flat), eliminating DC click artifacts at slice boundaries.
- **`detectOnsets(mono: Float32Array, sampleRate: number, options?: DetectOnsetsOptions): number[]`:**
  - Options: `{ sensitivity?: number; minGapSec?: number; trimStartSec?: number; trimEndSec?: number; fallbackStepSec?: number }` (`sensitivity` clamped `0..1`, default `0.6`; `minGapSec` default `0.11`).
  - Slices `mono` to `[trimStartSample, trimEndSample]` (clamped to buffer bounds), runs `computeSpectralFlux`, normalizes flux by max frame energy, applies an adaptive local moving average over window `15` frames (`±7`) with threshold `localMean * multiplier + noiseFloor`, where `multiplier = 2.4 - sensitivity * 1.4` (`2.4` strict .. `1.0` sensitive) and `noiseFloor = Math.max(peakFlux * 0.04, 1e-4)`.
  - Picks local flux maxima above threshold separated by at least `minGapSec`, maps frame index to absolute seconds (`trimStartSec + sample / sampleRate`), snaps to `findNearestZeroCrossing`, and if `< 2` onsets are found on a non-silent clip (e.g. ambient pad/drone), falls back deterministically to a uniform grid every `fallbackStepSec = 0.28s` across the trimmed window!
- **`buildWaveformPeaks(mono: Float32Array, bucketCount = 120): number[]`:**
  - Downsamples PCM into `bucketCount` (`16..512`) normalized `[0, 1]` peak amplitudes for fast HiDPI Canvas 2D rendering.

### B. Decoder (`packages/audio/src/decode.ts`)

- Constants: `MAX_AUDIO_FILE_BYTES = 25 * 1024 * 1024` (25 MB), `SUPPORTED_AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.webm'`.
- `decodeAudioArrayBuffer(rawBytes: ArrayBuffer, ctx?: AudioContext): Promise<DecodeAudioResult>`:
  - Returns `{ ok: true; buffer: AudioBuffer; mono: Float32Array; sampleRate: number; durationSec: number } | { ok: false; error: string }`.
  - Always passes `rawBytes.slice(0)` to `decodeAudioData` so the caller's `rawBytes` is never detached.
  - Catches decode/codec errors and returns clean Turkish messages (e.g. `"Ses dosyası çözümlenemedi. Bu tarayıcıda MP3, M4A veya WAV formatı önerilir."`).
- `decodeAudioFile(file: File, ctx?: AudioContext): Promise<{ ok: true; rawBytes: ArrayBuffer; buffer: AudioBuffer; mono: Float32Array; sampleRate: number; durationSec: number } | { ok: false; error: string }>`:
  - Rejects empty files (`0` bytes) and files `> MAX_AUDIO_FILE_BYTES` with Turkish validation errors before decoding.

### C. Custom Audio Player (`packages/audio/src/slicer.ts`)

- Types:
  - `export type CustomAudioPlaybackMode = 'onset' | 'flow';`
  - `export interface CustomAudioTrackConfig { mode: CustomAudioPlaybackMode; sensitivity: number; flowStepMs: number; trimStartSec: number; trimEndSec: number; }`
- Class `CustomAudioPlayer`:
  - Constructor accepts optional `ProceduralAudio` instance (or creates/uses a provided `AudioContext`/master node getter).
  - `loadBuffer(buffer: AudioBuffer, onsetsSec: readonly number[], config: CustomAudioTrackConfig): void`: stores buffer, filters/clamps `onsetsSec` inside `[trimStartSec, trimEndSec]` (re-building uniform fallback if `< 1` onset inside trim range), resets playback cursor to `trimStartSec` and `onsetIndex = 0`.
  - `updateConfig(config: CustomAudioTrackConfig, recomputedOnsetsSec?: readonly number[]): void`: updates trim/mode/flowStep without wiping the buffer.
  - `resetCursor(): void`: resets `onsetIndex = 0` and `flowCursorSec = trimStartSec`.
  - `stopAll(): void`: fades out (`15 ms`) and stops active `AudioBufferSourceNode` voices cleanly.
  - `triggerBounce(intensity = 0.8): boolean`:
    - Safe no-op (`false`) in headless Node or when muted / no buffer loaded.
    - **`onset` mode:** Picks `startSec = activeOnsets[onsetIndex % activeOnsets.length]`, determines `nextOnset = activeOnsets[(onsetIndex + 1) % ...]` or `trimEndSec`, clamps slice duration to `[0.09s, 0.65s]` (`minSliceSec = 0.09`, `maxSliceSec = 0.65`), advances `onsetIndex`, schedules `BufferSource.start(now, startSec, sliceDur + 0.01)` with `5 ms` linear/exp fade-in and `35 ms` fade-out routed to master output.
    - **`flow` mode:** Uses `stepSec = clamp(flowStepMs / 1000, 0.12, 0.42)` from `flowCursorSec`; if `flowCursorSec + 0.06 >= trimEndSec`, wraps `flowCursorSec = trimStartSec`; plays `[flowCursorSec, min(trimEndSec, flowCursorSec + stepSec + 0.03)]` with `8 ms` attack / `28 ms` release and advances `flowCursorSec += stepSec` (wrapping to `trimStartSec` at `trimEndSec`).
    - Enforces voice cap `<= 2` active voices (oldest voice ramps down over `18 ms` and stops).
  - `preview(count = 3): void`: plays `count` spaced slices (`240 ms` apart) for instant studio auditioning.

### D. IndexedDB Track Store (`packages/audio/src/trackStore.ts`)

- Constants: `AUDIO_DB_NAME = '2d_basic_games_audio_v1'`, `AUDIO_STORE_NAME = 'tracks'`, `MAX_STORED_TRACKS = 12`.
- Types:
  - `StoredAudioTrackMeta`: `{ id: string; name: string; mimeType: string; byteLength: number; durationSec: number; sampleRate: number; peaks: number[]; onsetsSec: number[]; config: CustomAudioTrackConfig; createdAt: number; }`
  - `StoredAudioTrack extends StoredAudioTrackMeta`: `{ rawBytes: ArrayBuffer; }`
  - `TrackStore`: `{ listTracks(): Promise<StoredAudioTrackMeta[]>; getTrack(id: string): Promise<StoredAudioTrack | null>; saveTrack(track: StoredAudioTrack): Promise<StoredAudioTrackMeta[]>; updateTrackConfig(id: string, config: CustomAudioTrackConfig, onsetsSec?: number[]): Promise<StoredAudioTrackMeta | null>; deleteTrack(id: string): Promise<StoredAudioTrackMeta[]>; }`
- Factories:
  - `createIndexedDbTrackStore(): TrackStore`: safe browser IndexedDB wrapper with fallback to `createMemoryTrackStore()` if `indexedDB` is unavailable (Node/private sandbox), enforcing `MAX_STORED_TRACKS = 12` (evicting oldest or rejecting with clear error when full — specifically evicting oldest unused track if needed or capping cleanly at 12) and `MAX_AUDIO_FILE_BYTES`.
  - `createMemoryTrackStore(): TrackStore`: deterministic in-memory implementation for Vitest Node tests.

### E. Minimal Arcade Custom Audio Studio UI (`games/ring-escape/src/ui/audioStudio.ts`)

- Mounted cleanly inside Tab 1 (`Toplar & Mod`) of `RingEscapeControls` directly under the `Melodi / Tını / Tema` row:
  - **Track Selector + Upload Trigger:** `<select>` (`Yerleşik Melodi` default vs saved IndexedDB tracks) + `<label class="re-file-label">` (`MP3 / Ses Ekle`, `accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.webm"`) + delete icon button when a custom track is active.
  - **Studio Card (visible only when a custom track is selected — progressive disclosure!):**
    - HiDPI Canvas 2D waveform (`120` peak bars in `--border-strong`, active `[trimStart, trimEnd]` region highlighted with `--accent-primary` tint & border, onset markers drawn as crisp `--accent-telemetry` ticks).
    - **Playback Mode Toggle:** Segmented 2-button bar (`Vuruş Dilimi` | `Akış Kapısı`) with `aria-pressed`.
    - **Sliders (`re-grid-2`):**
      - `Başlangıç` / `Bitiş` (`minClipSec = 1.5s`, tabular time labels `0:12.4`).
      - Dynamic parameter: `Hassasiyet` (`0.15..0.95` in `onset` mode, live-recomputing onsets from cached mono/PCM or re-analyzing) OR `Adım Süresi` (`120..420 ms` in `flow` mode).
    - **Actions:** `Önizle` button (triggers 3-hit audition via `CustomAudioPlayer.preview()`).
  - Strict `MASTER.md` compliance: ZERO raw hex values in `games/ring-escape/index.html` component rules (Canvas reads CSS custom properties via `getComputedStyle`), ZERO emojis, inline SVG icons only, `:focus-visible`, `prefers-reduced-motion`, and `role="status"` / `role="alert"` banners.

---

## 4. Strict File Scope

### Create
- `packages/audio/src/onset.ts`
- `packages/audio/src/decode.ts`
- `packages/audio/src/slicer.ts`
- `packages/audio/src/trackStore.ts`
- `packages/audio/tests/onset.test.ts`
- `packages/audio/tests/slicer-store.test.ts`
- `games/ring-escape/src/ui/audioStudio.ts`

### Modify
- `packages/audio/src/synth.ts` (expose `getContext()` and `getMasterOutputNode()` cleanly)
- `packages/audio/src/index.ts` (re-export `onset`, `decode`, `slicer`, `trackStore` APIs & types)
- `games/ring-escape/src/sim/types.ts` (add optional `customAudioId?: string` to `ScenarioConfig`)
- `games/ring-escape/src/sim/scenario.ts` (preserve/sanitize optional `customAudioId`)
- `games/ring-escape/src/audio/soundMap.ts` (integrate `CustomAudioPlayer` for bounce events + clean `melodyId` fallback)
- `games/ring-escape/src/ui/controls.ts` (mount `AudioStudioPanel` inside Tab 1 `Toplar & Mod`, pass `customAudioId` into `draft` & callbacks)
- `games/ring-escape/src/main.ts` (wire `IndexedDbTrackStore`, `decodeAudioFile`, `detectOnsets`, live track switching/trimming/preview, and reset cursor sync)
- `games/ring-escape/index.html` (add token-compliant `.re-audio-*` CSS rules for waveform box, sliders, and track strip)
- `games/ring-escape/tests/scenario-storage.test.ts` (verify `customAudioId` normalization & storage round-trip)
- `games/ring-escape/AGENTS.md` (document custom audio studio module & flow)
- `docs/NOW.md` + move `docs/plans/active/07-custom-audio-studio.md` → `docs/plans/archive/07-custom-audio-studio.md` (Commit 6 only)

### Do Not Touch
- `packages/core/*`
- `apps/hub/*`
- `games/weapon-ball/*`
- `games/block-breaker/*`
- `vite.config.ts`, `tsconfig.json`, `package.json`, `.githooks/*`

---

## 5. Exact Technical Contracts & Key Symbols

- **`packages/audio/src/index.ts` exports:**
  - Existing: `ProceduralAudio`, `midiToFreq`, `NoteTimbre`
  - New: `mixDownToMono`, `computeSpectralFlux`, `findNearestZeroCrossing`, `detectOnsets`, `buildWaveformPeaks`, `DetectOnsetsOptions`, `MAX_AUDIO_FILE_BYTES`, `SUPPORTED_AUDIO_ACCEPT`, `decodeAudioArrayBuffer`, `decodeAudioFile`, `DecodeAudioResult`, `CustomAudioPlaybackMode`, `CustomAudioTrackConfig`, `CustomAudioPlayer`, `AUDIO_DB_NAME`, `AUDIO_STORE_NAME`, `MAX_STORED_TRACKS`, `StoredAudioTrackMeta`, `StoredAudioTrack`, `TrackStore`, `createIndexedDbTrackStore`, `createMemoryTrackStore`.
- **`games/ring-escape/src/sim/types.ts`:**
  - `ScenarioConfig` gains `customAudioId?: string;`.
- **`games/ring-escape/src/audio/soundMap.ts`:**
  - `RingEscapeSoundMap`: `setCustomTrack(buffer, onsetsSec, config)`, `updateCustomTrackConfig(config, onsetsSec?)`, `clearCustomTrack()`, `hasCustomTrack()`, `previewCustomTrack(count?)`, `getAudioContext()`.
  - `ring_bounce` / `lip_bounce` events invoke `customPlayer.triggerBounce(intensity)` when a custom track is active (honoring `MIN_NOTE_GAP_MS = 55ms`), and fall back to `playNextMelodyNote(...)` otherwise; `ring_break`, `ball_split`, `swarm_boost`, `ball_eliminated`, and `match_end` retain crisp synth feedback.

---

## 6. Atomic Commit Sequence

Execute sequentially. Run every commit's proof command before checking off `[x]` and committing via Conventional Commits. (PowerShell note: chain checks with `; if ($LASTEXITCODE -eq 0) { ... }` instead of `&&`.)

- [x] **Commit 1:** `feat(audio): add pure-TS spectral flux onset detector and waveform peak builder`
  - Work: Implement `packages/audio/src/onset.ts` (`mixDownToMono`, iterative Radix-2 FFT + Hann `computeSpectralFlux`, `findNearestZeroCrossing`, `detectOnsets` with adaptive moving-average thresholding, trim windowing, and ambient fallback grid, plus `buildWaveformPeaks`) and `packages/audio/tests/onset.test.ts` covering synthetic multi-pulse signal onset detection, sensitivity ordering, trim window filtering, zero-crossing snapping, drone fallback, and peak normalization.
  - Proof: `npm run typecheck; if ($LASTEXITCODE -eq 0) { npm test -- packages/audio }`

- [x] **Commit 2:** `feat(audio): add custom audio slicer, decoder, and IndexedDB track store`
  - Work: Add `getContext()` and `getMasterOutputNode()` to `packages/audio/src/synth.ts`; create `packages/audio/src/decode.ts`, `packages/audio/src/slicer.ts` (`CustomAudioPlayer` with `onset` & `flow` engines, `5 ms`/`35 ms` envelopes, `<= 2` voice cap, headless safety), and `packages/audio/src/trackStore.ts` (`createIndexedDbTrackStore`, `createMemoryTrackStore`); export all from `packages/audio/src/index.ts`; create `packages/audio/tests/slicer-store.test.ts` covering `decodeAudioArrayBuffer` copy safety & error handling, `CustomAudioPlayer` `onset`/`flow`/choke/mute/headless behavior, and `TrackStore` CRUD + max-track cap.
  - Proof: `npm run typecheck; if ($LASTEXITCODE -eq 0) { npm test -- packages/audio }`

- [x] **Commit 3:** `feat(ring-escape): add customAudioId metadata and custom audio playback in soundMap`
  - Work: Add optional `customAudioId?: string` to `ScenarioConfig` in `games/ring-escape/src/sim/types.ts` and preserve/sanitize it in `games/ring-escape/src/sim/scenario.ts`; update `games/ring-escape/src/audio/soundMap.ts` to route bounce events to `CustomAudioPlayer` when loaded and fall back cleanly to `melodyId`; extend `games/ring-escape/tests/scenario-storage.test.ts` for `customAudioId` round-trip.
  - Proof: `npm run typecheck; if ($LASTEXITCODE -eq 0) { npm test -- games/ring-escape }`

- [x] **Commit 4:** `feat(ring-escape): build minimal custom MP3 studio UI with waveform trim and modes`
  - Work: Create `games/ring-escape/src/ui/audioStudio.ts` (`AudioStudioPanel` with track select, audio upload input, HiDPI Canvas 2D waveform + trim window + onset ticks, `Vuruş Dilimi` / `Akış Kapısı` mode toggle, trim/sensitivity/step sliders, `Önizle` & `Sil` controls); wire it inside Tab 1 of `games/ring-escape/src/ui/controls.ts`; add token-compliant styles in `games/ring-escape/index.html` (zero raw hex in component rules, zero emojis, zero `transition: all`, `:focus-visible`, `prefers-reduced-motion`).
  - Proof: `npm run typecheck; if ($LASTEXITCODE -eq 0) { npm run build }`

- [x] **Commit 5:** `feat(ring-escape): wire IndexedDB track loading, live switching, and docs`
  - Work: Wire `IndexedDbTrackStore`, `decodeAudioFile`, `detectOnsets`, `buildWaveformPeaks`, live config/trim updates, `Önizle`, and scenario switching/reset cursor sync in `games/ring-escape/src/main.ts`; update `games/ring-escape/AGENTS.md` (<80 lines) documenting the custom audio flow.
  - Proof: `npm run verify`

- [x] **Commit 6:** `docs(audio): complete browser visual QA, archive plan 07, and refresh handoff`
  - Work: Start `npm run dev` and run Browser Visual QA via browser subagent at Desktop (`1440×900` inside `apps/hub`) and Mobile (`390×844` standalone) with `0` console errors: generate a temporary synthetic PCM WAV Blob in browser/test context (never committed to git!), upload it through the `MP3 / Ses Ekle` input, verify waveform + onset ticks render crisply, test trim sliders, switch between `Vuruş Dilimi` and `Akış Kapısı`, test `Önizle`, reload page to confirm IndexedDB persistence, verify switching back to `Yerleşik Melodi` works, and check mobile drawer scrolling with zero horizontal overflow. Move `docs/plans/active/07-custom-audio-studio.md` → `docs/plans/archive/07-custom-audio-studio.md` and refresh `docs/NOW.md` (<60 lines).
  - Proof: `npm run verify` exit code `0` + Browser Visual QA verified with `0` console errors.

---

## 7. Pitfalls & Invariants Guardrails

- **`ArrayBuffer` Detachment in `decodeAudioData`:** Always pass `rawBytes.slice(0)` to `decodeAudioData()`, never the same `ArrayBuffer` saved to IndexedDB.
- **Safari / iOS `.ogg` Codec Rejections:** Handle `decodeAudioData` rejections cleanly with a user-facing Turkish alert (`role="alert"`) and never crash the studio UI or leave half-saved corrupt tracks in IndexedDB.
- **Click/Pop & Rattle Protection:** Snap onsets to `findNearestZeroCrossing`, apply `5 ms` fade-in + `35 ms` fade-out, cap active custom voices at `<= 2` with `18 ms` choke ramp, keep `MIN_NOTE_GAP_MS = 55 ms` in `soundMap.ts`, and route through `ProceduralAudio`'s `DynamicsCompressorNode`.
- **Ambient / Silent Audio Edge Cases:** If spectral flux finds `< 2` onsets (ambient pad, drone, or very soft track), fall back cleanly to a uniform `0.28s` grid inside the trimmed window so bounces always produce sound.
- **Headless Purity & `.gitignore` Hygiene:** Keep `games/ring-escape/src/sim/` 100% pure (`tests/boundary.test.ts`), keep `docs/NOW.md` `< 60` lines, and never commit `.mp3`/`.wav`/audio fixtures.

---

## 8. Fresh-Session Opener (Copy to Next Session)

> `docs/NOW.md` ve `docs/plans/active/07-custom-audio-studio.md` dosyalarını oku. Sadece plandaki dosya kapsamı içinde kalarak Commit 1'den Commit 6'ya kadar atomik commit'lerle sırayla uygula; her commit öncesi kanıt komutlarını çalıştırıp checkbox'ları işaretle. `npm run verify` ve masaüstü (`1440×900` Hub) + mobil (`390×844`) görsel QA'yı (sentetik tarayıcı içi WAV ile yükleme, dalga formu, trim, `Vuruş Dilimi` / `Akış Kapısı` ve IndexedDB kalıcılığı dahil) 0 konsol hatasıyla tamamla, ardından Plan 07'yi `docs/plans/archive/07-custom-audio-studio.md` altına taşıyıp `docs/NOW.md` handoff'unu güncelle.
