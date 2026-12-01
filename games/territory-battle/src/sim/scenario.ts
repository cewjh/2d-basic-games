import { resolveHpDisplayMode, type HpDisplayMode } from '@games/core';
import type {
  EmblemId,
  GridSize,
  MapLayout,
  RpsRule,
  ScenarioConfig,
  TeamConfig,
  TerritoryMode,
  TerritoryRulesConfig,
  ThemeId
} from './types';

const VALID_MODES = new Set<TerritoryMode>([
  'pong-wars',
  'cannon-wheel',
  'rps-arena',
  'swarm-clash'
]);

export function isUnitArenaMode(mode: TerritoryMode): boolean {
  return mode === 'rps-arena' || mode === 'swarm-clash';
}
const VALID_GRID_SIZES = new Set<GridSize>([24, 32, 40, 48]);
const VALID_LAYOUTS = new Set<MapLayout>([
  'split',
  'quadrants',
  'asymmetric',
  'pillars',
  'cross-walls'
]);
const VALID_RPS_RULES = new Set<RpsRule>(['conversion', 'elimination']);
const VALID_EMBLEMS = new Set<EmblemId>([
  'none',
  'crown',
  'star',
  'shield',
  'bolt',
  'rock',
  'paper',
  'scissors'
]);
const VALID_THEMES = new Set<ThemeId>([
  'arcade-clash',
  'neon-grid',
  'imperial-gold',
  'arctic-front'
]);
const VALID_HP_DISPLAY = new Set<HpDisplayMode>(['center', 'badge', 'ring']);

const DEFAULT_TEAM_PALETTE = [
  { label: 'Kızıl', color: '#FF4D2E', accentColor: '#FFA08F', emblem: 'crown' as EmblemId },
  { label: 'Buzul', color: '#38BDF8', accentColor: '#BAE6FD', emblem: 'shield' as EmblemId },
  { label: 'Altın', color: '#FACC15', accentColor: '#FEF08A', emblem: 'star' as EmblemId },
  { label: 'Eflatun', color: '#D946EF', accentColor: '#F5D0FE', emblem: 'bolt' as EmblemId }
] as const;

const RPS_DEFAULTS = [
  { label: 'Taş', color: '#FF4D2E', accentColor: '#FFA08F', emblem: 'rock' as EmblemId },
  { label: 'Kağıt', color: '#38BDF8', accentColor: '#BAE6FD', emblem: 'paper' as EmblemId },
  { label: 'Makas', color: '#FACC15', accentColor: '#FEF08A', emblem: 'scissors' as EmblemId }
] as const;

function clampNumber(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, raw));
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNumber(raw, min, max, fallback));
}

function normalizeColor(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function normalizeGridSize(raw: unknown): GridSize {
  if (typeof raw === 'number' && VALID_GRID_SIZES.has(raw as GridSize)) {
    return raw as GridSize;
  }
  return 32;
}

export function cloneScenario(scenario: ScenarioConfig): ScenarioConfig {
  return {
    ...scenario,
    teams: scenario.teams.map((team) => ({ ...team })),
    rules: { ...scenario.rules }
  };
}

export function normalizeScenario(
  input: unknown
): { ok: true; scenario: ScenarioConfig } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Senaryo bir JSON nesnesi olmalıdır.' };
  }

  const raw = input as Record<string, unknown>;
  const id =
    typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim().slice(0, 64)
      : 'custom-territory';
  const name =
    typeof raw.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 48)
      : 'Özel Bölge Savaşı';

  const mode = raw.mode === 'preset' ? 'preset' : 'custom';
  const gameMode: TerritoryMode = VALID_MODES.has(raw.gameMode as TerritoryMode)
    ? (raw.gameMode as TerritoryMode)
    : 'pong-wars';
  const seed = clampInt(raw.seed, 1, 2147483647, 20260801);
  const themeId: ThemeId = VALID_THEMES.has(raw.themeId as ThemeId)
    ? (raw.themeId as ThemeId)
    : 'arcade-clash';

  if (!Array.isArray(raw.teams) || raw.teams.length < 2) {
    return { ok: false, error: 'En az 2 takım tanımlanmalıdır.' };
  }

  const rawRules =
    raw.rules && typeof raw.rules === 'object' && !Array.isArray(raw.rules)
      ? (raw.rules as Record<string, unknown>)
      : {};

  const rules: TerritoryRulesConfig = {
    gridSize: normalizeGridSize(rawRules.gridSize),
    mapLayout: VALID_LAYOUTS.has(rawRules.mapLayout as MapLayout)
      ? (rawRules.mapLayout as MapLayout)
      : gameMode === 'cannon-wheel'
        ? 'quadrants'
        : 'split',
    ballsPerTeam: clampInt(rawRules.ballsPerTeam, 1, 6, 2),
    ballSpeed: clampInt(rawRules.ballSpeed, 260, 960, 540),
    powerupsEnabled:
      typeof rawRules.powerupsEnabled === 'boolean' ? rawRules.powerupsEnabled : true,
    powerupIntervalSec: Number(clampNumber(rawRules.powerupIntervalSec, 2, 15, 5).toFixed(1)),
    capitalCores:
      gameMode === 'cannon-wheel'
        ? true
        : typeof rawRules.capitalCores === 'boolean'
          ? rawRules.capitalCores
          : false,
    coreHp: clampInt(rawRules.coreHp, 6, 80, 24),
    underdogBoost: typeof rawRules.underdogBoost === 'boolean' ? rawRules.underdogBoost : false,
    wheelSpeedDeg: clampInt(rawRules.wheelSpeedDeg, 120, 420, 260),
    unitsPerTeam: clampInt(rawRules.unitsPerTeam, 10, 40, 24),
    rpsRule: VALID_RPS_RULES.has(rawRules.rpsRule as RpsRule)
      ? (rawRules.rpsRule as RpsRule)
      : 'conversion',
    unitSpeed: clampInt(rawRules.unitSpeed, 120, 360, 230),
    unitHp: clampInt(rawRules.unitHp, 1, 6, 1),
    showEyes:
      typeof rawRules.showEyes === 'boolean' ? rawRules.showEyes : !isUnitArenaMode(gameMode),
    dominationPct: clampInt(rawRules.dominationPct, 70, 100, 85),
    maxDurationSec: clampInt(rawRules.maxDurationSec, 20, 180, 65)
  };

  const targetCount = gameMode === 'rps-arena' ? 3 : Math.max(2, Math.min(4, raw.teams.length));
  const teams: TeamConfig[] = [];

  for (let i = 0; i < targetCount; i += 1) {
    const source =
      i < raw.teams.length && raw.teams[i] && typeof raw.teams[i] === 'object'
        ? (raw.teams[i] as Record<string, unknown>)
        : {};
    const fallback =
      gameMode === 'rps-arena' ? RPS_DEFAULTS[i]! : DEFAULT_TEAM_PALETTE[i]!;
    const slot = i + 1;

    const label =
      typeof source.label === 'string' && source.label.trim().length > 0
        ? source.label.trim().slice(0, 18)
        : fallback.label;
    const color = normalizeColor(source.color, fallback.color);
    const accentColor = normalizeColor(source.accentColor, fallback.accentColor);
    const avatarUrl =
      typeof source.avatarUrl === 'string' && source.avatarUrl.trim().length > 0
        ? source.avatarUrl.trim()
        : undefined;
    const hpDisplay = VALID_HP_DISPLAY.has(source.hpDisplay as HpDisplayMode)
      ? (source.hpDisplay as HpDisplayMode)
      : resolveHpDisplayMode({ avatarUrl });
    const emblem: EmblemId =
      gameMode === 'rps-arena'
        ? fallback.emblem
        : VALID_EMBLEMS.has(source.emblem as EmblemId)
          ? (source.emblem as EmblemId)
          : fallback.emblem;

    teams.push({
      id: `team-${slot}`,
      slot,
      label,
      color,
      accentColor,
      avatarUrl,
      hpDisplay,
      emblem
    });
  }

  return {
    ok: true,
    scenario: {
      id,
      name,
      mode,
      gameMode,
      seed,
      themeId,
      teams,
      rules
    }
  };
}
