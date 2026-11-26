import { describe, expect, it } from 'vitest';
import classic1v1 from '../scenarios/1v1-classic.json';
import battleRoyale8 from '../scenarios/battle-royale-8.json';
import bossRaid from '../scenarios/boss-raid.json';
import teamfight2v2 from '../scenarios/teamfight-2v2.json';
import { SIM_HZ, WeaponBallEngine, type ScenarioConfig } from '../src/sim';

function runMatchToEnd(scenario: ScenarioConfig) {
  const engine = new WeaponBallEngine(scenario);
  const maxTicks = SIM_HZ * 135;
  for (let i = 0; i < maxTicks; i += 1) {
    if (engine.getState().phase === 'finished') {
      break;
    }
    engine.stepFixedTick();
  }
  const state = engine.getState();
  return {
    phase: state.phase,
    summary: state.summary,
    fighters: state.fighters.map((f) => ({
      id: f.id,
      x: f.x,
      y: f.y,
      hp: f.hp,
      weaponId: f.weaponId,
      scaling: { ...f.scaling }
    })),
    events: engine.getAllEvents()
  };
}

describe('weapon-ball seed determinism', () => {
  const presets: ScenarioConfig[] = [
    classic1v1 as ScenarioConfig,
    battleRoyale8 as ScenarioConfig,
    teamfight2v2 as ScenarioConfig,
    bossRaid as ScenarioConfig
  ];

  it.each(presets.map((s) => [s.id, s] as const))(
    'produces identical state and EventLedger for %s with the same seed',
    (_id, scenario) => {
      const runA = runMatchToEnd(scenario);
      const runB = runMatchToEnd(scenario);

      expect(runA.phase).toBe('finished');
      expect(runA.summary).not.toBeNull();
      expect(runA.summary).toEqual(runB.summary);
      expect(runA.fighters).toEqual(runB.fighters);
      expect(runA.events).toEqual(runB.events);
    }
  );

  it('produces identical replay for pickup + introWheel scenarios', () => {
    const scenario: ScenarioConfig = {
      ...(classic1v1 as ScenarioConfig),
      id: 'pickup-wheel-determinism',
      seed: 98765,
      weaponMode: 'pickup',
      introWheel: true
    };

    const runA = runMatchToEnd(scenario);
    const runB = runMatchToEnd(scenario);

    expect(runA.phase).toBe('finished');
    expect(runA.summary).toEqual(runB.summary);
    expect(runA.events).toEqual(runB.events);
  });

  it('produces different trajectories/events when seed changes', () => {
    const base = classic1v1 as ScenarioConfig;
    const runA = runMatchToEnd({ ...base, seed: 101 });
    const runB = runMatchToEnd({ ...base, seed: 202 });

    expect(runA.events).not.toEqual(runB.events);
  });
});
