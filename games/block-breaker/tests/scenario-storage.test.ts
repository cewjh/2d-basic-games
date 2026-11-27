import { describe, expect, it } from 'vitest';
import classic1v1 from '../scenarios/1v1-classic.json';
import fusionClash from '../scenarios/fusion-clash.json';
import {
  cloneScenario,
  MAX_CLONE_CAP,
  MAX_DURATION_SEC,
  MIN_CLONE_CAP,
  MIN_DURATION_SEC,
  normalizeScenario,
  type ScenarioConfig
} from '../src/sim';
import {
  CUSTOM_SCENARIOS_STORAGE_KEY,
  deleteCustomScenario,
  exportScenarioJson,
  loadCustomScenarios,
  parseScenarioJson,
  saveCustomScenario,
  stripEphemeralAvatars,
  type StorageReadWriter
} from '../src/ui/storage';

function createMemoryStorage(): StorageReadWriter & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, val: string) => {
      map.set(key, val);
    },
    dump: () => Object.fromEntries(map.entries())
  };
}

describe('block-breaker scenario normalization & storage', () => {
  it('deep-clones scenarios without aliasing nested arrays', () => {
    const original = cloneScenario(fusionClash as ScenarioConfig);
    const copy = cloneScenario(original);
    copy.racers[0]!.label = 'Modified';
    copy.course.layers[0]!.hp = 9999;

    expect(original.racers[0]!.label).not.toBe('Modified');
    expect(original.course.layers[0]!.hp).not.toBe(9999);
  });

  it('falls back lanes-stacked to lanes-vertical when racer count is not 2', () => {
    const scenario = cloneScenario(fusionClash as ScenarioConfig);
    scenario.layoutMode = 'lanes-stacked';
    scenario.racers.push({
      id: 'extra-3',
      label: 'Lazer',
      color: '#3B82F6',
      primaryAbility: 'lazer'
    });

    const result = normalizeScenario(scenario);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.scenario.layoutMode).toBe('lanes-vertical');
      expect(result.scenario.racers.length).toBe(3);
    }
  });

  it('deduplicates secondaryAbility equal to primaryAbility and clamps limits', () => {
    const raw = cloneScenario(classic1v1 as ScenarioConfig);
    raw.racers[0]!.primaryAbility = 'speedy';
    raw.racers[0]!.secondaryAbility = 'speedy';
    raw.course.maxBallsPerLane = 999;
    raw.course.maxDurationSec = 3;

    const resHigh = normalizeScenario(raw);
    expect(resHigh.ok).toBe(true);
    if (resHigh.ok) {
      expect(resHigh.scenario.racers[0]!.secondaryAbility).toBeUndefined();
      expect(resHigh.scenario.course.maxBallsPerLane).toBe(MAX_CLONE_CAP);
      expect(resHigh.scenario.course.maxDurationSec).toBe(MIN_DURATION_SEC);
    }

    raw.course.maxBallsPerLane = 1;
    raw.course.maxDurationSec = 999;
    const resLow = normalizeScenario(raw);
    expect(resLow.ok).toBe(true);
    if (resLow.ok) {
      expect(resLow.scenario.course.maxBallsPerLane).toBe(MIN_CLONE_CAP);
      expect(resLow.scenario.course.maxDurationSec).toBe(MAX_DURATION_SEC);
    }
  });

  it('rejects malformed or under-populated racer lists', () => {
    expect(normalizeScenario(null).ok).toBe(false);
    expect(normalizeScenario({ racers: [] }).ok).toBe(false);
    const oneRacer = cloneScenario(classic1v1 as ScenarioConfig);
    oneRacer.racers = [oneRacer.racers[0]!];
    expect(normalizeScenario(oneRacer).ok).toBe(false);
  });

  it('strips ephemeral blob URLs and round-trips custom scenarios in storage', () => {
    const mem = createMemoryStorage();
    const custom = cloneScenario(classic1v1 as ScenarioConfig);
    custom.id = 'custom-bb-test';
    custom.title = 'Özel Test';
    custom.mode = 'custom';
    custom.racers[0]!.avatarUrl = 'blob:http://localhost:5173/1234';

    const stripped = stripEphemeralAvatars(custom);
    expect(stripped.racers[0]!.avatarUrl).toBeUndefined();

    const saved = saveCustomScenario(custom, mem);
    expect(saved.length).toBe(1);
    expect(mem.dump()[CUSTOM_SCENARIOS_STORAGE_KEY]).toBeTruthy();

    const loaded = loadCustomScenarios(mem);
    expect(loaded.length).toBe(1);
    expect(loaded[0]!.id).toBe('custom-bb-test');
    expect(loaded[0]!.racers[0]!.avatarUrl).toBeUndefined();

    const afterDelete = deleteCustomScenario('custom-bb-test', mem);
    expect(afterDelete.length).toBe(0);
  });

  it('exports and imports scenario JSON cleanly while rejecting corrupt JSON', () => {
    const scenario = cloneScenario(fusionClash as ScenarioConfig);
    scenario.racers[0]!.avatarUrl = 'blob:http://localhost:5173/temp-avatar';
    const json = exportScenarioJson(scenario);
    expect(json).not.toContain('blob:');

    const parsed = parseScenarioJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scenario.title).toBe(scenario.title);
      expect(parsed.scenario.layoutMode).toBe('lanes-stacked');
    }

    expect(parseScenarioJson('{not-valid-json').ok).toBe(false);
  });
});
