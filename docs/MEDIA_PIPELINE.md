# Media & Audio Pipeline (`2d-basic-games`)

Ücretsiz, deterministik ve ticari kullanıma güvenli **3 katmanlı görsel ve ses üretim rehberi**.

## 1. Görsel Üretim (3 Katman)

1. **Birincil — Prosedürel Canvas 2D & Vektör SVG:**
   - Oyun içi tüm şekiller, silahlar, parçacıklar, trail efektleri ve UI ikonları kodla (Canvas 2D / inline SVG) üretilir.
   - Sıfır harici dosya yükü, her çözünürlükte netlik ve AI ajanların doğrudan kodla iyileştirebilmesi.
2. **İkincil — Özel Sprite / Thumbnail (`image-generator`):**
   - Kodla çizmesi zor detaylı sanat veya video kapağı gerektiğinde Antigravity dahili `image-generator` kullanılır.
   - **Tutarlılık kuralı:** Önce tek bir *anchor* (referans) görsel onayla; tüm seti sabit ışık (sol-üst), tutarlı outline ve paletle bu referansa bağla; alpha/kenar QA'sı yap.
3. **Gelecek Video Export Fazı (Kapsam Dışı — Hazır Kanca):**
   - Headless Playwright frame-stepping (`window.__<GAME>_DRIVER__.stepFrame`) → FFmpeg `image2pipe` (`1080×1920`, `60fps`, `H.264 yuv420p`, `+faststart`).

## 2. Ses Üretim (3 Katman)

1. **Birincil — Prosedürel Web Audio (`@games/audio`) / ZzFX:**
   - Fizik hızı, kombo ve `EventLedger` olaylarına göre anlık sentezlenir; `GainNode` zarflarında click/pop önlemek için `exponentialRampToValueAtTime` kullanılır.
   - Video export fazında aynı zaman damgalı event listesinden offline WAV (`Tone.Offline` / Web Audio offline) üretilir.
2. **İkincil — GPU Gerektirmeyen Ücretsiz Hazır SFX:**
   - Ek preset gerekirse `sfxbrew` (`npx -y sfxbrew`, MIT) veya `SEGAN` (Apache-2.0, `listen sheet` destekli).
3. **Gelecek İçerik/Video Fazı — Lokal Açık-Ağırlık AI Ses & Müzik:**
   - **Lokal Stüdyo:** `Mirli` (MIT — tek çatı altında lokal MCP & HTTP API; NVIDIA GPU önerilir).
   - **SFX:** `Stable Audio 3.0 Small SFX` (\$1M altı ciroda ticari kullanım serbest).
   - **BGM / Müzik:** `ACE-Step 1.5` (MIT, <4GB VRAM, BPM/süre kontrollü).
   - **Seslendirme (TTS):** `Kokoro-82M` (Apache-2.0, CPU dostu İngilizce) veya `Qwen3-TTS` (Apache-2.0, çok dilli).
   - **Yasak:** Ücretsiz planı ticari kullanıma kapalı bulut servisleri (örn. ElevenLabs / Suno free tier) otomasyon çıktılarında kullanılmaz.

## 3. Lisans & Public Repo Kuralı

- Telifli takım logoları, markalar veya özel medyalar asla `assets/packs/` veya `games/*` içine commit edilmez.
- Özel/lokal dosyalar yalnızca `.gitignore` altındaki `assets/custom/` ve `games/*/scenarios/local/` yollarında tutulur.
