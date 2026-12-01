import {
  onBridgeMessage,
  resolveHpDisplayMode,
  sendToParent,
  type HubToGameMessage,
  type TimedEvent
} from '@games/core';
import classicPongWars from '../scenarios/classic-pong-wars.json';
import quadCannonWheel from '../scenarios/quad-cannon-wheel.json';
import rpsShowdown from '../scenarios/rps-showdown.json';
import swarmClash from '../scenarios/swarm-clash.json';
import underdogComeback from '../scenarios/underdog-comeback.json';
import { TerritoryBattleSoundMap } from './audio/soundMap';
import { FxSystem } from './render/particles';
import { PresentationDirector } from './render/presentation';
import { TerritoryBattleRenderer } from './render/renderer';
import {
  cloneScenario,
  normalizeScenario,
  SIM_HZ,
  TerritoryBattleEngine,
  type MatchSummary,
  type ScenarioConfig,
  type SimEvent,
  type SimState,
  type TeamConfig,
  type ThemeId
} from './sim';
import { TerritoryBattleControls } from './ui/controls';
import {
  deleteCustomScenario,
  loadCustomScenarios,
  saveCustomScenario
} from './ui/storage';

export interface TerritoryBattleDriver {
  loadScenario: (scenario: ScenarioConfig) => void;
  stepFrame: (fps?: number) => SimState;
  render: () => void;
  getState: () => SimState;
  getSummary: () => MatchSummary | null;
  getEvents: () => readonly TimedEvent<SimEvent>[];
}

declare global {
  interface Window {
    __TERRITORY_BATTLE_DRIVER__?: TerritoryBattleDriver;
  }
}

const PRESET_SCENARIOS: readonly ScenarioConfig[] = [
  classicPongWars as ScenarioConfig,
  quadCannonWheel as ScenarioConfig,
  rpsShowdown as ScenarioConfig,
  swarmClash as ScenarioConfig,
  underdogComeback as ScenarioConfig
];

function findPreset(id: string): ScenarioConfig | undefined {
  return PRESET_SCENARIOS.find((s) => s.id === id);
}

function bootstrap(): void {
  const canvas = document.getElementById('tb-canvas') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d') ?? null;
  const uiRoot = document.getElementById('tb-ui-root');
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

  const engine = new TerritoryBattleEngine(currentScenario);
  const renderer = new TerritoryBattleRenderer();
  const fx = new FxSystem();
  const presentation = new PresentationDirector();
  const soundMap = new TerritoryBattleSoundMap();

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  fx.setReducedMotion(prefersReduced);
  presentation.setReducedMotion(prefersReduced);
  presentation.reset(engine.getState(), currentScenario.name);
  renderer.preloadAvatars(currentScenario.teams);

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
    presentation.reset(engine.getState(), currentScenario.name);
    soundMap.reset();
    renderer.preloadAvatars(currentScenario.teams);
    paused = false;
    matchEndSent = false;
    controls.setScenario(currentScenario);
    controls.setPaused(false);
  };

  const applyLiveVisuals = (
    teams: TeamConfig[],
    themeId: ThemeId,
    showEyes: boolean
  ): void => {
    const state = engine.getState();
    currentScenario = {
      ...currentScenario,
      themeId,
      teams: teams.map((t) => ({ ...t })),
      rules: {
        ...currentScenario.rules,
        showEyes
      }
    };
    state.themeId = themeId;
    state.showEyes = showEyes;

    for (const cfg of teams) {
      const targetTeam = state.teams.find((t) => t.slot === cfg.slot);
      if (targetTeam) {
        targetTeam.label = cfg.label;
        targetTeam.color = cfg.color;
        targetTeam.accentColor = cfg.accentColor;
        targetTeam.avatarUrl = cfg.avatarUrl;
        targetTeam.hpDisplay = resolveHpDisplayMode(cfg);
        targetTeam.emblem = cfg.emblem;
      }

      const stat = state.stats[cfg.id];
      if (stat) {
        stat.label = cfg.label;
        stat.color = cfg.color;
        stat.emblem = cfg.emblem;
      }

      for (const ball of state.balls) {
        if (ball.teamSlot === cfg.slot) {
          ball.label = cfg.label;
          ball.color = cfg.color;
          ball.accentColor = cfg.accentColor;
          ball.avatarUrl = cfg.avatarUrl;
          ball.hpDisplay = resolveHpDisplayMode(cfg);
          ball.emblem = cfg.emblem;
        }
      }

      for (const core of state.cores) {
        if (core.teamSlot === cfg.slot) {
          core.label = cfg.label;
          core.color = cfg.color;
          core.accentColor = cfg.accentColor;
          core.avatarUrl = cfg.avatarUrl;
          core.hpDisplay = resolveHpDisplayMode(cfg);
          core.emblem = cfg.emblem;
        }
      }

      for (const turret of state.turrets) {
        if (turret.teamSlot === cfg.slot) {
          turret.color = cfg.color;
        }
      }

      for (const wheel of state.wheels) {
        if (wheel.teamSlot === cfg.slot) {
          wheel.color = cfg.color;
        }
      }

      for (const proj of state.projectiles) {
        if (proj.teamSlot === cfg.slot) {
          proj.color = cfg.color;
        }
      }

      for (const unit of state.rpsUnits) {
        if (unit.teamSlot === cfg.slot) {
          unit.color = cfg.color;
          unit.accentColor = cfg.accentColor;
          unit.avatarUrl = cfg.avatarUrl;
          unit.emblem = cfg.emblem;
        }
      }
    }

    renderer.preloadAvatars(teams);
    renderer.render(ctx, state, fx, presentation);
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

  const controls = new TerritoryBattleControls(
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
      onLiveVisualUpdate: (teams, themeId, showEyes) => {
        applyLiveVisuals(teams, themeId, showEyes);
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
      }
    }
  );

  // Expose deterministic frame driver for headless visual/video export pipelines
  window.__TERRITORY_BATTLE_DRIVER__ = {
    loadScenario: (scenario: ScenarioConfig) => {
      const validated = normalizeScenario(scenario);
      applyAndReset(validated.ok ? validated.scenario : scenario);
      renderer.render(ctx, engine.getState(), fx, presentation);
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
      presentation.consumeEvents(events, state);
      presentation.update(dt, state);
      return state;
    },
    render: () => {
      renderer.render(ctx, engine.getState(), fx, presentation);
    },
    getState: () => engine.getState(),
    getSummary: () => engine.getSummary(),
    getEvents: () => engine.allEvents()
  };

  // Wire Hub <-> iframe GameBridge
  const unsubscribeBridge = onBridgeMessage<HubToGameMessage>((msg) => {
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
          if ('teams' in payload && Array.isArray(payload.teams)) {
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

  sendToParent({ type: 'READY', gameId: 'territory-battle' });

  let lastTime = performance.now();
  const loop = (now: number): void => {
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (!paused) {
      const simDt = presentation.computeSimDt(rawDt, speed);
      if (simDt > 0) {
        engine.step(simDt);
      }
      const events = engine.drainEvents();
      const state = engine.getState();
      fx.consumeEvents(events, state);
      fx.update(rawDt, state);
      presentation.consumeEvents(events, state);
      const presUpdate = presentation.update(rawDt, state);
      soundMap.processEvents(events, state.endgameSurge);
      if (presUpdate.leadChanged) {
        soundMap.playLeadChange();
      }
      soundMap.updateCountdown(state);

      if (state.phase === 'running' && now - lastStatsPushAt >= 250) {
        lastStatsPushAt = now;
        const leader = Object.values(state.stats).sort((a, b) => {
          if (state.gameMode === 'rps-arena' && b.unitCount !== a.unitCount) {
            return b.unitCount - a.unitCount;
          }
          return b.sharePct - a.sharePct;
        })[0];
        sendToParent({
          type: 'STATS_UPDATE',
          payload: {
            phase: state.phase,
            elapsedSec: state.elapsedSec,
            leaderLabel: leader?.label ?? '',
            leaderSharePct: leader?.sharePct ?? 0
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
            finishReason: state.summary.reason,
            durationSec: state.summary.durationSec
          }
        });
      }
    }

    renderer.render(ctx, engine.getState(), fx, presentation);
    window.requestAnimationFrame(loop);
  };

  window.addEventListener('pagehide', () => {
    unsubscribeBridge();
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
    controls.dispose();
  });

  renderer.render(ctx, engine.getState(), fx, presentation);
  window.requestAnimationFrame(loop);
}

bootstrap();
