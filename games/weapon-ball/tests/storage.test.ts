import { describe, expect, it } from 'vitest';
import type { ScenarioConfig } from '../src/sim';
import {
  CUSTOM_SCENARIOS_STORAGE_KEY,
  deleteCustomScenario,
  exportScenarioJson,
  loadCustomScenarios,
  parseScenarioJson,
  saveCustomScenario
} from '../src/ui/storage';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  };
}

const SAMPLE_CUSTOM: ScenarioConfig = {
  id: 'custom-test-1',
  name: 'Custom Arena',
  description: 'Test custom mode',
  mode: 'custom',
  seed: 4242,
  weaponMode: 'fixed',
  introWheel: false,
  maxDurationSec: 90,
  arena: {
    initialSize: 880,
    minSize: 380,
    gravityEnabled: false,
    shrinkArena: true,
    shrinkRate: 6
  },
  fighters: [
    {
      id: 'f1',
      label: 'Alpha',
      weaponId: 'sword',
      maxHp: 180,
      radiusScale: 1.1,
      color: '#FF6464',
      accentColor: '#FF4D2E',
      avatarUrl: 'blob:http://localhost/temp-avatar',
      team: 'Red'
    },
    {
      id: 'f2',
      label: 'Beta',
      weaponId: 'bow',
      maxHp: 160,
      radiusScale: 1,
      color: '#06B6D4',
      accentColor: '#06B6D4',
      avatarUrl: 'data:image/png;base64,AAAA',
      team: 'Blue'
    }
  ]
};

describe('weapon-ball custom scenario storage & JSON', () => {
  it('saves, loads, updates, and deletes custom scenarios while stripping blob URLs', () => {
    const storage = createMemoryStorage();
    expect(loadCustomScenarios(storage)).toEqual([]);

    const afterSave = saveCustomScenario(SAMPLE_CUSTOM, storage);
    expect(afterSave).toHaveLength(1);
    expect(afterSave[0]!.fighters[0]!.avatarUrl).toBeUndefined();
    expect(afterSave[0]!.fighters[1]!.avatarUrl).toBe('data:image/png;base64,AAAA');

    const loaded = loadCustomScenarios(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.name).toBe('Custom Arena');

    const updated = saveCustomScenario({ ...SAMPLE_CUSTOM, name: 'Updated Arena' }, storage);
    expect(updated).toHaveLength(1);
    expect(updated[0]!.name).toBe('Updated Arena');

    const afterDelete = deleteCustomScenario('custom-test-1', storage);
    expect(afterDelete).toEqual([]);
  });

  it('handles corrupted storage payloads gracefully', () => {
    const storage = createMemoryStorage();
    storage.setItem(CUSTOM_SCENARIOS_STORAGE_KEY, '{broken json');
    expect(loadCustomScenarios(storage)).toEqual([]);
  });

  it('round-trips scenario JSON export and import safely', () => {
    const json = exportScenarioJson(SAMPLE_CUSTOM);
    const parsed = parseScenarioJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scenario.id).toBe('custom-test-1');
      expect(parsed.scenario.mode).toBe('custom');
      expect(parsed.scenario.fighters[0]!.avatarUrl).toBeUndefined();
    }

    expect(parseScenarioJson('not json').ok).toBe(false);
    expect(parseScenarioJson(JSON.stringify({ fighters: [] })).ok).toBe(false);
  });
});
