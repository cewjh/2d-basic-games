import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  cloneScenario,
  SIM_HZ,
  TerritoryBattleEngine,
  type ScenarioConfig
} from '../src/sim';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCENARIOS_DIR = path.resolve(__dirname, '../scenarios');

function loadPreset(filename: string): ScenarioConfig {
  const raw = fs.readFileSync(path.join(SCENARIOS_DIR, filename), 'utf8');
  return JSON.parse(raw) as ScenarioConfig;
}

describe('territory-battle seed determinism', () => {
  const presets = [
    'classic-pong-wars.json',
    'quad-cannon-wheel.json',
    'rps-showdown.json',
    'swarm-clash.json',
    'underdog-comeback.json'
  ];

  for (const filename of presets) {
    it(`produces identical grid, stats, summary, and EventLedger for ${filename} with the same seed`, () => {
      const scenarioA = loadPreset(filename);
      const scenarioB = loadPreset(filename);

      const engineA = new TerritoryBattleEngine(scenarioA);
      const engineB = new TerritoryBattleEngine(scenarioB);

      engineA.stepTicks(SIM_HZ * 12);
      engineB.stepTicks(SIM_HZ * 12);

      const stateA = engineA.getState();
      const stateB = engineB.getState();

      expect(Array.from(stateA.grid.cells)).toEqual(Array.from(stateB.grid.cells));
      expect(stateA.stats).toEqual(stateB.stats);
      expect(stateA.summary).toEqual(stateB.summary);
      expect(engineA.allEvents()).toEqual(engineB.allEvents());
    });
  }

  it('diverges cleanly when seeds differ', () => {
    const base = loadPreset('classic-pong-wars.json');
    const alt = cloneScenario(base);
    alt.seed = base.seed + 77;

    const engineA = new TerritoryBattleEngine(base);
    const engineB = new TerritoryBattleEngine(alt);

    engineA.stepTicks(SIM_HZ * 10);
    engineB.stepTicks(SIM_HZ * 10);

    expect(Array.from(engineA.getState().grid.cells)).not.toEqual(
      Array.from(engineB.getState().grid.cells)
    );
  });
});
