import { describe, expect, it } from 'vitest';
import classicEscape from '../scenarios/classic-escape.json';
import {
  cloneScenario,
  MAX_BALL_RADIUS,
  MAX_DURATION_SEC,
  MAX_GAP_DEG,
  MAX_GRAVITY,
  MAX_MAX_BALLS,
  MAX_MAX_SPEED,
  MAX_RING_COUNT,
  MAX_RING_THICKNESS,
  MAX_ROTATION_DEG,
  MIN_BALL_RADIUS,
  MIN_DURATION_SEC,
  MIN_GAP_DEG,
  MIN_GRAVITY,
  MIN_MAX_BALLS,
  MIN_MAX_SPEED,
  MIN_RING_COUNT,
  MIN_RING_THICKNESS,
  MIN_ROTATION_DEG,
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
  stripEphemeralAvatars
} from '../src/ui/storage';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('ring-escape scenario normalization and storage', () => {
  it('deep clones scenarios without shared mutable nested references', () => {
    const original = classicEscape as ScenarioConfig;
    const copy = cloneScenario(original);

    copy.racers[0]!.label = 'Değişti';
    copy.rules.ringCount = 3;

    expect(original.racers[0]!.label).toBe('Kıvılcım');
    expect(original.rules.ringCount).toBe(10);
  });

  it('clamps numeric rules and ball radius bounds safely', () => {
    const over = {
      ...(classicEscape as ScenarioConfig),
      racers: [{ id: 'r1', label: 'Big', color: '#22D3EE', radius: 999 }],
      rules: {
        ...(classicEscape as ScenarioConfig).rules,
        ringCount: 99,
        ringThickness: 100,
        gapAngleDeg: 360,
        rotationSpeedDeg: 999,
        gravity: 9999,
        maxBalls: 200,
        maxBallSpeed: 99999,
        maxDurationSec: 9999
      }
    };
    const resOver = normalizeScenario(over);
    expect(resOver.ok).toBe(true);
    if (resOver.ok) {
      expect(resOver.scenario.racers[0]!.radius).toBe(MAX_BALL_RADIUS);
      expect(resOver.scenario.rules.ringCount).toBe(MAX_RING_COUNT);
      expect(resOver.scenario.rules.ringThickness).toBe(MAX_RING_THICKNESS);
      expect(resOver.scenario.rules.gapAngleDeg).toBe(MAX_GAP_DEG);
      expect(resOver.scenario.rules.rotationSpeedDeg).toBe(MAX_ROTATION_DEG);
      expect(resOver.scenario.rules.gravity).toBe(MAX_GRAVITY);
      expect(resOver.scenario.rules.maxBalls).toBe(MAX_MAX_BALLS);
      expect(resOver.scenario.rules.maxBallSpeed).toBe(MAX_MAX_SPEED);
      expect(resOver.scenario.rules.maxDurationSec).toBe(MAX_DURATION_SEC);
    }

    const under = {
      ...(classicEscape as ScenarioConfig),
      racers: [{ id: 'r1', label: 'Tiny', color: '#22D3EE', radius: 1 }],
      rules: {
        ...(classicEscape as ScenarioConfig).rules,
        ringCount: 0,
        ringThickness: 1,
        gapAngleDeg: 2,
        rotationSpeedDeg: 1,
        gravity: -100,
        maxBalls: 1,
        maxBallSpeed: 10,
        maxDurationSec: 2
      }
    };
    const resUnder = normalizeScenario(under);
    expect(resUnder.ok).toBe(true);
    if (resUnder.ok) {
      expect(resUnder.scenario.racers[0]!.radius).toBe(MIN_BALL_RADIUS);
      expect(resUnder.scenario.rules.ringCount).toBe(MIN_RING_COUNT);
      expect(resUnder.scenario.rules.ringThickness).toBe(MIN_RING_THICKNESS);
      expect(resUnder.scenario.rules.gapAngleDeg).toBe(MIN_GAP_DEG);
      expect(resUnder.scenario.rules.rotationSpeedDeg).toBe(MIN_ROTATION_DEG);
      expect(resUnder.scenario.rules.gravity).toBe(MIN_GRAVITY);
      expect(resUnder.scenario.rules.maxBalls).toBe(MIN_MAX_BALLS);
      expect(resUnder.scenario.rules.maxBallSpeed).toBe(MIN_MAX_SPEED);
      expect(resUnder.scenario.rules.maxDurationSec).toBe(MIN_DURATION_SEC);
    }
  });

  it('rejects invalid shapes and out-of-range racer counts per mode', () => {
    expect(normalizeScenario(null).ok).toBe(false);
    expect(normalizeScenario([]).ok).toBe(false);

    const raceWithOne = normalizeScenario({
      ...(classicEscape as ScenarioConfig),
      mode: 'race',
      racers: [{ id: 'r1', label: 'Solo', color: '#22D3EE' }]
    });
    expect(raceWithOne.ok).toBe(false);

    const escapeWithFive = normalizeScenario({
      ...(classicEscape as ScenarioConfig),
      mode: 'escape',
      racers: [
        { id: 'r1', label: '1', color: '#22D3EE' },
        { id: 'r2', label: '2', color: '#FF4D2E' },
        { id: 'r3', label: '3', color: '#FACC15' },
        { id: 'r4', label: '4', color: '#A855F7' },
        { id: 'r5', label: '5', color: '#10B981' }
      ]
    });
    expect(escapeWithFive.ok).toBe(false);
  });

  it('saves, loads, updates, and deletes custom scenarios in storage while stripping blob URLs', () => {
    const storage = new MemoryStorage();
    const custom: ScenarioConfig = {
      ...(classicEscape as ScenarioConfig),
      id: 'custom-re-1',
      name: 'Özel Halka',
      isCustom: true,
      racers: [
        {
          id: 'r1',
          label: 'Özel',
          color: '#22D3EE',
          avatarUrl: 'blob:http://localhost:5173/1234',
          hpDisplay: 'badge'
        }
      ]
    };

    const stripped = stripEphemeralAvatars(custom);
    expect(stripped.racers[0]!.avatarUrl).toBeUndefined();

    saveCustomScenario(custom, storage);
    const loaded = loadCustomScenarios(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.id).toBe('custom-re-1');
    expect(loaded[0]!.isCustom).toBe(true);
    expect(loaded[0]!.racers[0]!.avatarUrl).toBeUndefined();

    saveCustomScenario({ ...custom, name: 'Özel Halka Güncel' }, storage);
    expect(loadCustomScenarios(storage)[0]!.name).toBe('Özel Halka Güncel');

    const afterDelete = deleteCustomScenario('custom-re-1', storage);
    expect(afterDelete).toHaveLength(0);
    expect(loadCustomScenarios(storage)).toHaveLength(0);
  });

  it('round-trips JSON export/import and handles corrupt storage/JSON gracefully', () => {
    const storage = new MemoryStorage();
    storage.setItem(CUSTOM_SCENARIOS_STORAGE_KEY, '{corrupt json');
    expect(loadCustomScenarios(storage)).toEqual([]);

    const json = exportScenarioJson({
      ...(classicEscape as ScenarioConfig),
      racers: [
        {
          id: 'r1',
          label: 'Test',
          color: '#22D3EE',
          avatarUrl: 'blob:http://localhost/abc'
        }
      ]
    });
    const parsed = parseScenarioJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scenario.isCustom).toBe(true);
      expect(parsed.scenario.racers[0]!.avatarUrl).toBeUndefined();
    }

    expect(parseScenarioJson('not json').ok).toBe(false);
  });

  it('normalizes and round-trips customAudioId through storage and JSON export/import', () => {
    const storage = new MemoryStorage();
    const withAudio = normalizeScenario({
      ...(classicEscape as ScenarioConfig),
      id: 'custom-re-audio',
      isCustom: true,
      customAudioId: '  track-abc-123  '
    });
    expect(withAudio.ok).toBe(true);
    if (!withAudio.ok) {
      return;
    }
    expect(withAudio.scenario.customAudioId).toBe('track-abc-123');

    const emptyAudio = normalizeScenario({
      ...(classicEscape as ScenarioConfig),
      customAudioId: '   '
    });
    expect(emptyAudio.ok).toBe(true);
    if (emptyAudio.ok) {
      expect(emptyAudio.scenario.customAudioId).toBeUndefined();
    }

    const cloned = cloneScenario(withAudio.scenario);
    expect(cloned.customAudioId).toBe('track-abc-123');

    saveCustomScenario(withAudio.scenario, storage);
    const loaded = loadCustomScenarios(storage);
    expect(loaded[0]?.customAudioId).toBe('track-abc-123');

    const parsed = parseScenarioJson(exportScenarioJson(withAudio.scenario));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scenario.customAudioId).toBe('track-abc-123');
    }
  });
});
