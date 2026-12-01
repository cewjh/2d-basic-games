import {
  buildWaveformPeaks,
  createIndexedDbTrackStore,
  decodeAudioArrayBuffer,
  decodeAudioFile,
  detectOnsets,
  type CustomAudioTrackConfig,
  type StoredAudioTrack,
  type StoredAudioTrackMeta
} from '@games/audio';
import {
  onBridgeMessage,
  resolveHpDisplayMode,
  sendToParent,
  type HubToGameMessage,
  type TimedEvent
} from '@games/core';
import classicEscape from '../scenarios/classic-escape.json';
import eliminationRing from '../scenarios/elimination-ring.json';
import quadRace from '../scenarios/quad-race.json';
import splitChaos from '../scenarios/split-chaos.json';
import { RingEscapeSoundMap } from './audio/soundMap';
import { FxSystem } from './render/particles';
import { RingEscapeRenderer } from './render/renderer';
import {
  cloneScenario,
  normalizeScenario,
  RingEscapeEngine,
  SIM_HZ,
  type MatchSummary,
  type RacerConfig,
  type ScenarioConfig,
  type SimEvent,
  type SimState,
  type ThemeId
} from './sim';
import { RingEscapeControls } from './ui/controls';
import {
  deleteCustomScenario,
  loadCustomScenarios,
  saveCustomScenario
} from './ui/storage';

export interface RingEscapeDriver {
  loadScenario: (scenario: ScenarioConfig) => void;
  stepFrame: (fps?: number) => SimState;
  render: () => void;
  getState: () => SimState;
  getSummary: () => MatchSummary | null;
  getEvents: () => readonly TimedEvent<SimEvent>[];
}

declare global {
  interface Window {
    __RING_ESCAPE_DRIVER__?: RingEscapeDriver;
  }
}

const PRESET_SCENARIOS: readonly ScenarioConfig[] = [
  classicEscape as ScenarioConfig,
  splitChaos as ScenarioConfig,
  quadRace as ScenarioConfig,
  eliminationRing as ScenarioConfig
];

function findPreset(id: string): ScenarioConfig | undefined {
  return PRESET_SCENARIOS.find((s) => s.id === id);
}

function bootstrap(): void {
  const canvas = document.getElementById('re-canvas') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d') ?? null;
  const uiRoot = document.getElementById('re-ui-root');
  if (!canvas || !ctx || !uiRoot) {
    return;
  }

  let customScenarios: ScenarioConfig[] = loadCustomScenarios();

  const findScenario = (id: string): ScenarioConfig | undefined => {
    return findPreset(id) ?? customScenarios.find((s) => s.id === id);
  };

  const generateNextSeed = (prevSeed: number): number => {
    const candidate = 10_000_000 + Math.floor(Math.random() * 90_000_000);
    return candidate === prevSeed ? ((candidate + 7919) % 90_000_000) + 10_000_000 : candidate;
  };

  const initialScenario = cloneScenario(PRESET_SCENARIOS[0]!);
  initialScenario.seed = generateNextSeed(initialScenario.seed);
  let currentScenario: ScenarioConfig = initialScenario;

  const engine = new RingEscapeEngine(currentScenario);
  const renderer = new RingEscapeRenderer();
  const fx = new FxSystem();
  const soundMap = new RingEscapeSoundMap();
  const trackStore = createIndexedDbTrackStore();
  let audioTracks: StoredAudioTrackMeta[] = [];
  const decodedCache = new Map<
    string,
    { buffer: AudioBuffer; mono: Float32Array; sampleRate: number; durationSec: number }
  >();
  let activeTrackRequestId = 0;
  let pendingPersistTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingPersistArgs: {
    trackId: string;
    config: CustomAudioTrackConfig;
    onsetsSec: number[];
  } | null = null;

  soundMap.configure(currentScenario.melodyId, currentScenario.timbre);

  const flushPendingTrackConfig = (): void => {
    if (pendingPersistTimer !== null) {
      clearTimeout(pendingPersistTimer);
      pendingPersistTimer = null;
    }
    if (pendingPersistArgs) {
      const args = pendingPersistArgs;
      pendingPersistArgs = null;
      void trackStore.updateTrackConfig(args.trackId, args.config, args.onsetsSec);
    }
  };
  const cancelPendingTrackConfig = (trackId: string): void => {
    if (pendingPersistArgs?.trackId === trackId) {
      if (pendingPersistTimer !== null) {
        clearTimeout(pendingPersistTimer);
        pendingPersistTimer = null;
      }
      pendingPersistArgs = null;
    }
  };
  window.addEventListener('pagehide', flushPendingTrackConfig);

  const ensureDecodedTrack = async (
    track: StoredAudioTrack
  ): Promise<{
    buffer: AudioBuffer;
    mono: Float32Array;
    sampleRate: number;
    durationSec: number;
  } | null> => {
    const cached = decodedCache.get(track.id);
    if (cached) {
      return cached;
    }
    const decoded = await decodeAudioArrayBuffer(track.rawBytes, soundMap.getAudioContext());
    if (!decoded.ok) {
      return null;
    }
    const entry = {
      buffer: decoded.buffer,
      mono: decoded.mono,
      sampleRate: decoded.sampleRate,
      durationSec: decoded.durationSec
    };
    decodedCache.set(track.id, entry);
    return entry;
  };

  const activateCustomTrack = async (trackId: string | undefined): Promise<void> => {
    const reqId = ++activeTrackRequestId;
    if (!trackId) {
      soundMap.clearCustomTrack();
      return;
    }

    const cached = decodedCache.get(trackId);
    const meta = audioTracks.find((t) => t.id === trackId);
    if (cached && meta) {
      soundMap.setCustomTrack(cached.buffer, meta.onsetsSec, meta.config);
      return;
    }

    const stored = await trackStore.getTrack(trackId);
    if (reqId !== activeTrackRequestId) {
      return;
    }
    if (!stored) {
      soundMap.clearCustomTrack();
      return;
    }

    const decoded = await ensureDecodedTrack(stored);
    if (reqId !== activeTrackRequestId) {
      return;
    }
    if (!decoded) {
      soundMap.clearCustomTrack();
      controls.setAudioNotice({
        kind: 'error',
        text: 'Ses parçası çözümlenemedi; yerleşik melodi kullanılıyor.'
      });
      return;
    }
    soundMap.setCustomTrack(decoded.buffer, stored.onsetsSec, stored.config);
  };

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  fx.setReducedMotion(prefersReduced);
  renderer.preloadAvatars(currentScenario.racers);

  let paused = false;
  let speed = 1;
  let seedLocked = false;
  let matchEndSent = false;
  let lastStatsPushAt = 0;

  const preparePresetScenario = (preset: ScenarioConfig): ScenarioConfig => {
    const next = cloneScenario(preset);
    next.seed = seedLocked ? currentScenario.seed : generateNextSeed(currentScenario.seed);
    return next;
  };

  const unlockAudio = (): void => {
    soundMap.unlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  const applyAndReset = (nextScenario: ScenarioConfig): void => {
    currentScenario = cloneScenario(nextScenario);
    engine.reset(currentScenario);
    fx.reset();
    soundMap.reset();
    soundMap.configure(currentScenario.melodyId, currentScenario.timbre);
    renderer.preloadAvatars(currentScenario.racers);
    paused = false;
    matchEndSent = false;
    controls.setScenario(currentScenario);
    controls.setPaused(false);
    void activateCustomTrack(currentScenario.customAudioId);
  };

  const resetCurrentMatch = (): void => {
    if (seedLocked) {
      applyAndReset(currentScenario);
      return;
    }
    const next = cloneScenario(currentScenario);
    next.seed = generateNextSeed(currentScenario.seed);
    applyAndReset(next);
  };

  const applyLiveVisuals = (racers: RacerConfig[], themeId: ThemeId): void => {
    const state = engine.getState();
    currentScenario = {
      ...currentScenario,
      themeId,
      racers: racers.map((r) => ({ ...r }))
    };
    state.themeId = themeId;

    for (const cfg of racers) {
      const stat = state.stats[cfg.id];
      if (stat) {
        stat.label = cfg.label;
        stat.color = cfg.color;
      }
      for (const ball of state.balls) {
        if (ball.racerId === cfg.id) {
          ball.label = cfg.label;
          ball.color = cfg.color;
          ball.accentColor = cfg.accentColor;
          ball.avatarUrl = cfg.avatarUrl;
          ball.hpDisplay = resolveHpDisplayMode(cfg);
        }
      }
    }

    renderer.preloadAvatars(racers);
    renderer.render(ctx, state, fx);
  };

  const controls = new RingEscapeControls(
    uiRoot,
    PRESET_SCENARIOS,
    customScenarios,
    currentScenario,
    {
      onSelectScenario: (id) => {
        const preset = findPreset(id);
        if (preset) {
          applyAndReset(preparePresetScenario(preset));
          return;
        }
        const custom = customScenarios.find((s) => s.id === id);
        if (custom) {
          applyAndReset(custom);
        }
      },
      onTogglePause: () => {
        paused = !paused;
        controls.setPaused(paused);
      },
      onReset: () => {
        resetCurrentMatch();
      },
      onToggleSeedLock: (locked) => {
        seedLocked = locked;
        controls.setSeedLocked(seedLocked);
      },
      onToggleMute: () => {
        soundMap.unlock();
        soundMap.setMuted(!soundMap.isMuted());
        controls.setMuted(soundMap.isMuted());
      },
      onSetSpeed: (nextSpeed) => {
        speed = Math.max(0.25, Math.min(4, nextSpeed));
        controls.setSpeed(speed);
      },
      onApplyScenario: (scenario) => {
        applyAndReset(scenario);
      },
      onLiveVisualUpdate: (racers, themeId) => {
        applyLiveVisuals(racers, themeId);
      },
      onLiveAudioUpdate: (melodyId, timbre) => {
        currentScenario.melodyId = melodyId;
        currentScenario.timbre = timbre;
        soundMap.configure(melodyId, timbre);
      },
      onSaveCustomScenario: (scenario) => {
        const nextToSave = cloneScenario(scenario);
        if (findPreset(nextToSave.id)) {
          nextToSave.id = `custom-${nextToSave.id}-${Date.now().toString(36)}`;
        }
        nextToSave.isCustom = true;
        const validated = normalizeScenario(nextToSave);
        if (!validated.ok) {
          return;
        }
        customScenarios = saveCustomScenario(validated.scenario);
        controls.setCustomScenarios(customScenarios);
        const saved =
          customScenarios.find((s) => s.id === validated.scenario.id) ?? validated.scenario;
        applyAndReset(saved);
      },
      onDeleteCustomScenario: (scenarioId) => {
        customScenarios = deleteCustomScenario(scenarioId);
        controls.setCustomScenarios(customScenarios);
        if (currentScenario.id === scenarioId) {
          applyAndReset(preparePresetScenario(PRESET_SCENARIOS[0]!));
        }
      },
      onSelectCustomAudio: (trackId) => {
        currentScenario.customAudioId = trackId;
        controls.setAudioNotice(null);
        void activateCustomTrack(trackId);
      },
      onUploadCustomAudio: (file) => {
        void (async () => {
          soundMap.unlock();
          controls.setAudioNotice(null);
          controls.setAudioBusy(true, 'Ses çözümleniyor ve vuruşlar taranıyor...');
          try {
            const decoded = await decodeAudioFile(file, soundMap.getAudioContext());
            if (!decoded.ok) {
              controls.setAudioNotice({ kind: 'error', text: decoded.error });
              return;
            }

            const peaks = buildWaveformPeaks(decoded.mono, 120);
            const config: CustomAudioTrackConfig = {
              mode: 'onset',
              sensitivity: 0.6,
              flowStepMs: 240,
              trimStartSec: 0,
              trimEndSec: Number(decoded.durationSec.toFixed(1))
            };
            const onsetsSec = detectOnsets(decoded.mono, decoded.sampleRate, {
              sensitivity: config.sensitivity,
              trimStartSec: config.trimStartSec,
              trimEndSec: config.trimEndSec
            });

            const id = `trk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
            const track: StoredAudioTrack = {
              id,
              name: file.name.slice(0, 60) || 'Özel Ses',
              mimeType: file.type || 'audio/mpeg',
              byteLength: decoded.rawBytes.byteLength,
              durationSec: decoded.durationSec,
              sampleRate: decoded.sampleRate,
              peaks,
              onsetsSec,
              config,
              createdAt: Date.now(),
              rawBytes: decoded.rawBytes
            };

            audioTracks = await trackStore.saveTrack(track);
            decodedCache.set(id, {
              buffer: decoded.buffer,
              mono: decoded.mono,
              sampleRate: decoded.sampleRate,
              durationSec: decoded.durationSec
            });
            currentScenario.customAudioId = id;
            soundMap.setCustomTrack(decoded.buffer, onsetsSec, config);
            controls.setAudioTracks(audioTracks, id);
            controls.setAudioNotice({
              kind: 'status',
              text: `"${track.name}" yüklendi (${onsetsSec.length} vuruş).`
            });
          } catch {
            controls.setAudioNotice({
              kind: 'error',
              text: 'Ses tarayıcı deposuna kaydedilemedi.'
            });
          } finally {
            controls.setAudioBusy(false);
          }
        })();
      },
      onUpdateCustomAudioConfig: (trackId, config) => {
        const target = audioTracks.find((t) => t.id === trackId);
        if (!target) {
          return;
        }
        target.config = { ...config };
        const cached = decodedCache.get(trackId);
        if (cached) {
          target.onsetsSec = detectOnsets(cached.mono, cached.sampleRate, {
            sensitivity: config.sensitivity,
            trimStartSec: config.trimStartSec,
            trimEndSec: config.trimEndSec
          });

          if (currentScenario.customAudioId === trackId) {
            soundMap.updateCustomTrackConfig(config, target.onsetsSec);
          }
          controls.setAudioTracks(audioTracks, currentScenario.customAudioId);

          pendingPersistArgs = {
            trackId,
            config: { ...config },
            onsetsSec: [...target.onsetsSec]
          };
          if (pendingPersistTimer !== null) {
            clearTimeout(pendingPersistTimer);
          }
          pendingPersistTimer = setTimeout(() => {
            flushPendingTrackConfig();
          }, 60);
          return;
        }

        if (currentScenario.customAudioId === trackId) {
          soundMap.updateCustomTrackConfig(config);
        }
        controls.setAudioTracks(audioTracks, currentScenario.customAudioId);

        void (async () => {
          const stored = await trackStore.getTrack(trackId);
          if (!stored || !audioTracks.some((t) => t.id === trackId)) {
            return;
          }
          const decoded = await ensureDecodedTrack(stored);
          if (!decoded) {
            return;
          }
          const latestTarget = audioTracks.find((t) => t.id === trackId);
          if (!latestTarget) {
            return;
          }
          latestTarget.onsetsSec = detectOnsets(decoded.mono, decoded.sampleRate, {
            sensitivity: latestTarget.config.sensitivity,
            trimStartSec: latestTarget.config.trimStartSec,
            trimEndSec: latestTarget.config.trimEndSec
          });

          if (currentScenario.customAudioId === trackId) {
            soundMap.setCustomTrack(decoded.buffer, latestTarget.onsetsSec, latestTarget.config);
          }
          controls.setAudioTracks(audioTracks, currentScenario.customAudioId);
          await trackStore.updateTrackConfig(
            trackId,
            latestTarget.config,
            latestTarget.onsetsSec
          );
        })();
      },
      onPreviewCustomAudio: (trackId) => {
        void (async () => {
          soundMap.unlock();
          if (currentScenario.customAudioId !== trackId || !soundMap.hasCustomTrack()) {
            await activateCustomTrack(trackId);
          }
          soundMap.previewCustomTrack(3);
        })();
      },
      onDeleteCustomAudio: (trackId) => {
        void (async () => {
          activeTrackRequestId += 1;
          cancelPendingTrackConfig(trackId);
          flushPendingTrackConfig();
          audioTracks = await trackStore.deleteTrack(trackId);
          decodedCache.delete(trackId);
          if (currentScenario.customAudioId === trackId) {
            currentScenario.customAudioId = undefined;
            soundMap.clearCustomTrack();
          }
          controls.setAudioTracks(audioTracks, currentScenario.customAudioId);
          controls.setAudioNotice({ kind: 'status', text: 'Özel ses silindi.' });
        })();
      }
    }
  );

  void trackStore.listTracks().then(async (tracks) => {
    audioTracks = tracks;
    controls.setAudioTracks(audioTracks, currentScenario.customAudioId);
    if (currentScenario.customAudioId) {
      await activateCustomTrack(currentScenario.customAudioId);
    }
  });

  // Expose deterministic frame driver for headless visual/video export pipelines
  window.__RING_ESCAPE_DRIVER__ = {
    loadScenario: (scenario: ScenarioConfig) => {
      const validated = normalizeScenario(scenario);
      applyAndReset(validated.ok ? validated.scenario : scenario);
      renderer.render(ctx, engine.getState(), fx);
    },
    stepFrame: (fps = 60) => {
      if (!paused) {
        paused = true;
        controls.setPaused(true);
      }
      const safeFps = Math.max(1, fps);
      const dt = 1 / safeFps;
      const ticksPerFrame = Math.max(1, Math.round(SIM_HZ / safeFps));
      engine.stepTicks(ticksPerFrame);
      const events = engine.drainEvents();
      const state = engine.getState();
      fx.consumeEvents(events, state);
      fx.update(dt, state);
      return state;
    },
    render: () => {
      renderer.render(ctx, engine.getState(), fx);
    },
    getState: () => engine.getState(),
    getSummary: () => engine.getSummary(),
    getEvents: () => engine.allEvents()
  };

  // Wire Hub <-> iframe GameBridge
  onBridgeMessage<HubToGameMessage>((msg) => {
    switch (msg.type) {
      case 'PAUSE':
        paused = true;
        controls.setPaused(true);
        break;
      case 'RESUME':
        paused = false;
        controls.setPaused(false);
        break;
      case 'RESET':
        resetCurrentMatch();
        break;
      case 'SET_SPEED':
        if (Number.isFinite(msg.speed) && msg.speed > 0) {
          speed = Math.max(0.25, Math.min(4, msg.speed));
          controls.setSpeed(speed);
        }
        break;
      case 'INIT_SCENARIO': {
        const payload = msg.payload as { scenarioId?: string } | ScenarioConfig | null;
        if (payload && typeof payload === 'object') {
          if ('racers' in payload && Array.isArray(payload.racers)) {
            const validated = normalizeScenario(payload);
            if (validated.ok) {
              applyAndReset(validated.scenario);
            }
          } else if ('scenarioId' in payload && typeof payload.scenarioId === 'string') {
            const found = findScenario(payload.scenarioId);
            if (found) {
              applyAndReset(found);
            }
          }
        }
        break;
      }
    }
  });

  sendToParent({ type: 'READY', gameId: 'ring-escape' });

  let lastTime = performance.now();
  const loop = (now: number): void => {
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (!paused) {
      const simDt = rawDt * speed;
      engine.step(simDt);
      const events = engine.drainEvents();
      const state = engine.getState();
      fx.consumeEvents(events, state);
      fx.update(simDt, state);
      soundMap.processEvents(events, state.ringsTotal);

      if (state.phase === 'running' && now - lastStatsPushAt >= 250) {
        lastStatsPushAt = now;
        const leader = Object.values(state.stats).sort(
          (a, b) => b.ringsCleared - a.ringsCleared || b.bounces - a.bounces
        )[0];
        sendToParent({
          type: 'STATS_UPDATE',
          payload: {
            phase: state.phase,
            elapsedSec: state.elapsedSec,
            ringsRemaining: state.ringsRemaining,
            leaderLabel: leader?.label ?? ''
          }
        });
      }

      if (state.phase === 'finished' && !matchEndSent && state.summary) {
        matchEndSent = true;
        sendToParent({
          type: 'MATCH_END',
          payload: {
            winnerId: state.summary.winnerId,
            winnerLabel: state.summary.winnerLabel,
            finishReason: state.summary.finishReason,
            durationSec: state.summary.durationSec
          }
        });
      }
    }

    renderer.render(ctx, engine.getState(), fx);
    window.requestAnimationFrame(loop);
  };

  renderer.render(ctx, engine.getState(), fx);
  window.requestAnimationFrame(loop);
}

bootstrap();
