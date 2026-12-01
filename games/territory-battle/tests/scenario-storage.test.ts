import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cloneScenario, normalizeScenario, type ScenarioConfig } from '../src/sim';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCENARIOS_DIR = path.resolve(__dirname, '../scenarios');

function loadPreset(filename: string): ScenarioConfig {
  const raw = fs.readFileSync(path.join(SCENARIOS_DIR, filename), 'utf8');
  return JSON.parse(raw) as ScenarioConfig;
}

function createMemoryStorage(): StorageReadWriter {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  };
}

describe('territory-battle scenario normalization & storage', () => {
  it('validates and preserves all 5 built-in presets', () => {
    for (const file of [
      'classic-pong-wars.json',
      'quad-cannon-wheel.json',
      'rps-showdown.json',
      'swarm-clash.json',
      'underdog-comeback.json'
    ]) {
      const preset = loadPreset(file);
      const res = normalizeScenario(preset);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.scenario.gameMode).toBe(preset.gameMode);
        expect(res.scenario.rules.gridSize).toBe(preset.rules.gridSize);
        expect(res.scenario.teams.length).toBe(preset.teams.length);
      }
    }
  });

  it('clamps out-of-range parameters, rejects invalid payloads, and enforces 3 teams in rps-arena', () => {
    expect(normalizeScenario(null).ok).toBe(false);
    expect(normalizeScenario({ teams: [] }).ok).toBe(false);

    const res = normalizeScenario({
      id: 'clamped',
      name: 'Clamped Test',
      gameMode: 'rps-arena',
      seed: -50,
      themeId: 'unknown-theme',
      teams: [
        { label: 'A', color: 'not-hex', emblem: 'crown' },
        { label: 'B', color: '#112233', emblem: 'bolt' }
      ],
      rules: {
        gridSize: 99,
        dominationPct: 10,
        maxDurationSec: 999,
        unitsPerTeam: 5
      }
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.scenario.teams).toHaveLength(3);
      expect(res.scenario.teams[0]!.emblem).toBe('rock');
      expect(res.scenario.teams[1]!.emblem).toBe('paper');
      expect(res.scenario.teams[2]!.emblem).toBe('scissors');
      expect(res.scenario.rules.gridSize).toBe(32);
      expect(res.scenario.rules.dominationPct).toBe(70);
      expect(res.scenario.rules.maxDurationSec).toBe(180);
      expect(res.scenario.rules.unitsPerTeam).toBe(10);
      expect(res.scenario.seed).toBe(1);
    }
  });

  it('normalizes swarm-clash with 2-4 custom teams, custom emblems, and unitHp bounds (1..6, default 1)', () => {
    const swarmDefault = normalizeScenario({
      id: 'swarm-custom-2',
      name: 'Düello Sürüsü',
      gameMode: 'swarm-clash',
      teams: [
        { label: 'Kurtlar', color: '#FF4D2E', emblem: 'bolt' },
        { label: 'Şahinler', color: '#38BDF8', emblem: 'crown' },
        { label: 'Kartallar', color: '#FACC15', emblem: 'shield' },
        { label: 'Aslanlar', color: '#D946EF', emblem: 'star' }
      ],
      rules: {
        unitHp: 99
      }
    });
    expect(swarmDefault.ok).toBe(true);
    if (swarmDefault.ok) {
      expect(swarmDefault.scenario.teams).toHaveLength(4);
      expect(swarmDefault.scenario.teams[0]!.emblem).toBe('bolt');
      expect(swarmDefault.scenario.teams[1]!.emblem).toBe('crown');
      expect(swarmDefault.scenario.rules.unitHp).toBe(6);
      expect(swarmDefault.scenario.rules.showEyes).toBe(false);
    }

    const swarmUnspecifiedHp = normalizeScenario({
      id: 'swarm-default-hp',
      gameMode: 'swarm-clash',
      teams: [
        { label: 'A', color: '#FF4D2E', emblem: 'star' },
        { label: 'B', color: '#38BDF8', emblem: 'shield' }
      ],
      rules: {}
    });
    expect(swarmUnspecifiedHp.ok).toBe(true);
    if (swarmUnspecifiedHp.ok) {
      expect(swarmUnspecifiedHp.scenario.teams).toHaveLength(2);
      expect(swarmUnspecifiedHp.scenario.rules.unitHp).toBe(1);
    }
  });

  it('deep-clones scenarios without aliasing nested teams or rules', () => {
    const preset = loadPreset('classic-pong-wars.json');
    const copy = cloneScenario(preset);
    copy.teams[0]!.label = 'Modified';
    copy.rules.ballSpeed = 900;

    expect(preset.teams[0]!.label).toBe('Kızıl');
    expect(preset.rules.ballSpeed).toBe(540);
  });

  it('strips ephemeral blob: URLs and round-trips custom scenarios in storage', () => {
    const storage = createMemoryStorage();
    const base = loadPreset('classic-pong-wars.json');
    const custom = cloneScenario(base);
    custom.id = 'custom-tb-1';
    custom.name = 'Özel Çarpışma';
    custom.teams[0]!.avatarUrl = 'blob:http://localhost:5173/temp-avatar';
    custom.teams[1]!.avatarUrl = 'data:image/svg+xml;utf8,<svg/>';

    const stripped = stripEphemeralAvatars(custom);
    expect(stripped.teams[0]!.avatarUrl).toBeUndefined();
    expect(stripped.teams[1]!.avatarUrl).toBe('data:image/svg+xml;utf8,<svg/>');

    const afterSave = saveCustomScenario(custom, storage);
    expect(afterSave).toHaveLength(1);
    expect(storage.getItem(CUSTOM_SCENARIOS_STORAGE_KEY)).toBeTruthy();

    const loaded = loadCustomScenarios(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.mode).toBe('custom');
    expect(loaded[0]!.teams[0]!.avatarUrl).toBeUndefined();
    expect(loaded[0]!.teams[1]!.avatarUrl).toBe('data:image/svg+xml;utf8,<svg/>');

    const afterDelete = deleteCustomScenario('custom-tb-1', storage);
    expect(afterDelete).toHaveLength(0);
  });

  it('exports and parses JSON scenarios safely', () => {
    const base = loadPreset('quad-cannon-wheel.json');
    const json = exportScenarioJson(base);
    const parsed = parseScenarioJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scenario.gameMode).toBe('cannon-wheel');
      expect(parsed.scenario.teams).toHaveLength(4);
    }

    const bad = parseScenarioJson('{ invalid json');
    expect(bad.ok).toBe(false);
  });
});
