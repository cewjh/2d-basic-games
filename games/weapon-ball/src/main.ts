import { onBridgeMessage, sendToParent, type HubToGameMessage } from '@games/core';
import classic1v1 from '../scenarios/1v1-classic.json';
import battleRoyale8 from '../scenarios/battle-royale-8.json';
import bossRaid from '../scenarios/boss-raid.json';
import teamfight2v2 from '../scenarios/teamfight-2v2.json';
import { WeaponBallSoundMap } from './audio/soundMap';
import { FxSystem } from './render/particles';
import { WeaponBallRenderer } from './render/renderer';
import {
  cloneScenario,
  normalizeScenario,
  SIM_HZ,
  WeaponBallEngine,
  type FighterConfig,
  type MatchSummary,
  type ScenarioConfig,
  type SimEvent,
  type SimState
} from './sim';
import type { TimedEvent } from '@games/core';
import { WeaponBallControls } from './ui/controls';
import { deleteCustomScenario, loadCustomScenarios, saveCustomScenario } from './ui/storage';

export interface WeaponBallDriver {
  loadScenario: (scenario: ScenarioConfig) => void;
  stepFrame: (fps?: number) => SimState;
  render: () => void;
  getState: () => SimState;
  getSummary: () => MatchSummary | null;
  getEvents: () => readonly TimedEvent<SimEvent>[];
}

declare global {
  interface Window {
    __WEAPON_BALL_DRIVER__?: WeaponBallDriver;
  }
}

const PRESET_SCENARIOS: readonly ScenarioConfig[] = [
  classic1v1 as ScenarioConfig,
  battleRoyale8 as ScenarioConfig,
  teamfight2v2 as ScenarioConfig,
  bossRaid as ScenarioConfig
];

function findPreset(id: string): ScenarioConfig | undefined {
  return PRESET_SCENARIOS.find((s) => s.id === id);
}

function bootstrap(): void {
  const canvas = document.getElementById('wb-canvas') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d') ?? null;
  const uiRoot = document.getElementById('wb-ui-root');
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

  const engine = new WeaponBallEngine(currentScenario);
  const renderer = new WeaponBallRenderer();
  const fx = new FxSystem();
  const soundMap = new WeaponBallSoundMap();

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  fx.setReducedMotion(prefersReduced);
  renderer.preloadAvatars(currentScenario.fighters);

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
    renderer.preloadAvatars(currentScenario.fighters);
    paused = false;
    matchEndSent = false;
    controls.setScenario(currentScenario);
    controls.setPaused(false);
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

  const applyLiveVisuals = (fighters: FighterConfig[]): void => {
    const state = engine.getState();
    currentScenario = {
      ...currentScenario,
      fighters: fighters.map((f) => ({ ...f }))
    };
    for (const cfg of fighters) {
      const live = state.fighters.find((f) => f.id === cfg.id);
      if (live) {
        live.label = cfg.label;
        live.color = cfg.color;
        live.accentColor = cfg.accentColor;
        live.avatarUrl = cfg.avatarUrl;
        live.hpDisplay = cfg.hpDisplay;
        live.stats.label = cfg.label;
      }
    }
    renderer.preloadAvatars(fighters);
    renderer.render(ctx, state, fx);
  };

  const controls = new WeaponBallControls(uiRoot, PRESET_SCENARIOS, customScenarios, currentScenario, {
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
    onLiveVisualUpdate: (fighters) => {
      applyLiveVisuals(fighters);
    },
    onSaveCustomScenario: (scenario) => {
      const nextToSave = cloneScenario(scenario);
      if (findPreset(nextToSave.id)) {
        nextToSave.id = `custom-${nextToSave.id}-${Date.now().toString(36)}`;
      }
      nextToSave.mode = 'custom';
      const validated = normalizeScenario(nextToSave);
      if (!validated.ok) {
        return;
      }
      customScenarios = saveCustomScenario(validated.scenario);
      controls.setCustomScenarios(customScenarios);
      const saved = customScenarios.find((s) => s.id === validated.scenario.id) ?? validated.scenario;
      applyAndReset(saved);
    },
    onDeleteCustomScenario: (scenarioId) => {
      customScenarios = deleteCustomScenario(scenarioId);
      controls.setCustomScenarios(customScenarios);
      if (currentScenario.id === scenarioId) {
        applyAndReset(preparePresetScenario(PRESET_SCENARIOS[0]!));
      }
    }
  });

  // Expose deterministic frame driver for headless visual/video export pipelines
  window.__WEAPON_BALL_DRIVER__ = {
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
    getEvents: () => engine.getAllEvents()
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
          if ('fighters' in payload && Array.isArray(payload.fighters)) {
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

  sendToParent({ type: 'READY', gameId: 'weapon-ball' });

  let lastTime = performance.now();
  const loop = (now: number): void => {
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (!paused) {
      const simDt = rawDt * speed;
      engine.update(simDt);
      const events = engine.drainEvents();
      const state = engine.getState();
      fx.consumeEvents(events, state);
      fx.update(simDt, state);
      soundMap.processEvents(events);

      if (state.phase === 'fighting' && now - lastStatsPushAt >= 250) {
        lastStatsPushAt = now;
        sendToParent({
          type: 'STATS_UPDATE',
          payload: {
            phase: state.phase,
            elapsedSec: state.fightElapsedSec,
            aliveCount: state.fighters.filter((f) => f.alive).length,
            leadChanges: state.leadChanges
          }
        });
      }

      if (state.phase === 'finished' && !matchEndSent && state.summary) {
        matchEndSent = true;
        sendToParent({
          type: 'MATCH_END',
          payload: {
            winnerId: state.summary.winnerId,
            winnerTeam: state.summary.winnerTeam,
            winnerLabel: state.summary.winnerLabel,
            durationSec: state.summary.durationSec,
            leadChanges: state.summary.leadChanges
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
