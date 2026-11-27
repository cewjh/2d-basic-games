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

  let currentScenario: ScenarioConfig = cloneScenario(PRESET_SCENARIOS[0]!);

  const engine = new RingEscapeEngine(currentScenario);
  const renderer = new RingEscapeRenderer();
  const fx = new FxSystem();
  const soundMap = new RingEscapeSoundMap();
  soundMap.configure(currentScenario.melodyId, currentScenario.timbre);

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  fx.setReducedMotion(prefersReduced);
  renderer.preloadAvatars(currentScenario.racers);

  let paused = false;
  let speed = 1;
  let matchEndSent = false;
  let lastStatsPushAt = 0;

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
        const found = findScenario(id);
        if (found) {
          applyAndReset(found);
        }
      },
      onTogglePause: () => {
        paused = !paused;
        controls.setPaused(paused);
      },
      onReset: () => {
        applyAndReset(currentScenario);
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
          applyAndReset(PRESET_SCENARIOS[0]!);
        }
      }
    }
  );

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
      for (let i = 0; i < ticksPerFrame; i += 1) {
        engine.stepFixedTick();
      }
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
        applyAndReset(currentScenario);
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
