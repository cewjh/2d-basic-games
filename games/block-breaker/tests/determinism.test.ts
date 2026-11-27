import { describe, expect, it } from 'vitest';
import classic1v1 from '../scenarios/1v1-classic.json';
import fusionClash from '../scenarios/fusion-clash.json';
import quadRace4 from '../scenarios/quad-race-4.json';
import sharedPitChaos from '../scenarios/shared-pit-chaos.json';
import { BlockBreakerEngine, cloneScenario, type ScenarioConfig } from '../src/sim';

const PRESETS: readonly ScenarioConfig[] = [
  classic1v1 as ScenarioConfig,
  fusionClash as ScenarioConfig,
  quadRace4 as ScenarioConfig,
  sharedPitChaos as ScenarioConfig
];

function runSimulation(scenario: ScenarioConfig, ticks: number) {
  const engine = new BlockBreakerEngine(cloneScenario(scenario));
  engine.stepTicks(ticks);
  return {
    state: engine.getState(),
    summary: engine.getSummary(),
    events: engine.allEvents()
  };
}

describe('block-breaker determinism', () => {
  for (const preset of PRESETS) {
    it(`produces bit-for-bit identical state and event ledger for ${preset.id}`, () => {
      const runA = runSimulation(preset, 1200);
      const runB = runSimulation(preset, 1200);

      expect(runA.state.tick).toBe(runB.state.tick);
      expect(runA.state.phase).toBe(runB.state.phase);
      expect(runA.state.winnerId).toBe(runB.state.winnerId);
      expect(runA.state.stats).toEqual(runB.state.stats);
      expect(runA.summary).toEqual(runB.summary);
      expect(runA.events.length).toBeGreaterThan(0);
      expect(runA.events).toEqual(runB.events);
    });
  }

  it('diverges when seed changes', () => {
    const base = cloneScenario(classic1v1 as ScenarioConfig);
    const alt = cloneScenario(classic1v1 as ScenarioConfig);
    alt.seed = base.seed + 99;

    const runA = runSimulation(base, 480);
    const runB = runSimulation(alt, 480);

    expect(runA.events).not.toEqual(runB.events);
  });
});
