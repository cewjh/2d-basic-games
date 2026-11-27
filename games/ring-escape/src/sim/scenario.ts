import type { NoteTimbre } from '@games/audio';
import type { HpDisplayMode } from '@games/core';
import {
  DEFAULT_BALL_RADIUS,
  DEFAULT_DURATION_SEC,
  DEFAULT_GRAVITY,
  DEFAULT_MAX_BALLS,
  DEFAULT_MAX_SPEED,
  DEFAULT_RESTITUTION,
  DEFAULT_RING_THICKNESS,
  DEFAULT_SHRINK_RATE,
  GAME_MODE_LIMITS,
  MAX_BALL_RADIUS,
  MAX_DURATION_SEC,
  MAX_GAP_DEG,
  MAX_GRAVITY,
  MAX_MAX_BALLS,
  MAX_MAX_SPEED,
  MAX_RESTITUTION,
  MAX_RING_COUNT,
  MAX_RING_THICKNESS,
  MAX_ROTATION_DEG,
  MAX_SHRINK_RATE,
  MIN_BALL_RADIUS,
  MIN_DURATION_SEC,
  MIN_GAP_DEG,
  MIN_GRAVITY,
  MIN_MAX_BALLS,
  MIN_MAX_SPEED,
  MIN_RESTITUTION,
  MIN_RING_COUNT,
  MIN_RING_THICKNESS,
  MIN_ROTATION_DEG,
  MIN_SHRINK_RATE,
  RACER_PALETTE,
  type BounceRule,
  type GameMode,
  type MelodyId,
  type RacerConfig,
  type RingRulesConfig,
  type RotationPattern,
  type ScenarioConfig,
  type ThemeId
} from './types';

const VALID_MODES = new Set<GameMode>(['escape', 'race', 'elimination']);
const VALID_RULES = new Set<BounceRule>(['classic', 'grow', 'turbo', 'split']);
const VALID_PATTERNS = new Set<RotationPattern>(['alternating', 'same', 'accelerating']);
const VALID_MELODIES = new Set<MelodyId>([
  'pentatonic',
  'ode-to-joy',
  'fur-elise',
  'canon-d',
  'mountain-king'
]);
const VALID_TIMBRES = new Set<NoteTimbre>(['marimba', 'bell', 'synth']);
const VALID_THEMES = new Set<ThemeId>(['neon-prism', 'amber-forge', 'arctic-ice', 'solar-gold']);
const VALID_HP_DISPLAY = new Set<HpDisplayMode>(['center', 'badge', 'ring']);

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNum(value, min, max, fallback));
}

function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function cloneScenario(scenario: ScenarioConfig): ScenarioConfig {
  return {
    ...scenario,
    racers: scenario.racers.map((r) => ({ ...r })),
    rules: { ...scenario.rules }
  };
}

export function normalizeScenario(
  raw: unknown
): { ok: true; scenario: ScenarioConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Senaryo nesne biçiminde olmalıdır.' };
  }

  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim().length > 0 ? obj.id.trim() : 'custom-re';
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 48)
      : 'Özel Senaryo';
  const description = typeof obj.description === 'string' ? obj.description.trim() : undefined;
  const isCustom = typeof obj.isCustom === 'boolean' ? obj.isCustom : undefined;

  const seedRaw = typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed : 20260601;
  const seed = (Math.floor(Math.abs(seedRaw)) >>> 0) || 1;

  const mode: GameMode = VALID_MODES.has(obj.mode as GameMode)
    ? (obj.mode as GameMode)
    : 'escape';
  const bounceRule: BounceRule = VALID_RULES.has(obj.bounceRule as BounceRule)
    ? (obj.bounceRule as BounceRule)
    : 'classic';
  const melodyId: MelodyId = VALID_MELODIES.has(obj.melodyId as MelodyId)
    ? (obj.melodyId as MelodyId)
    : 'ode-to-joy';
  const customAudioId =
    typeof obj.customAudioId === 'string' && obj.customAudioId.trim().length > 0
      ? obj.customAudioId.trim().slice(0, 64)
      : undefined;
  const timbre: NoteTimbre = VALID_TIMBRES.has(obj.timbre as NoteTimbre)
    ? (obj.timbre as NoteTimbre)
    : 'marimba';
  const themeId: ThemeId = VALID_THEMES.has(obj.themeId as ThemeId)
    ? (obj.themeId as ThemeId)
    : 'neon-prism';

  if (!Array.isArray(obj.racers)) {
    return { ok: false, error: 'En az bir top tanımlanmalıdır.' };
  }

  const limits = GAME_MODE_LIMITS[mode];
  if (obj.racers.length < limits.minRacers || obj.racers.length > limits.maxRacers) {
    return {
      ok: false,
      error: `Bu mod için top sayısı ${limits.minRacers} ile ${limits.maxRacers} arasında olmalıdır.`
    };
  }

  const seenIds = new Set<string>();
  const racers: RacerConfig[] = [];
  for (let i = 0; i < obj.racers.length; i += 1) {
    const item = obj.racers[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'Geçersiz top tanımı.' };
    }
    const rec = item as Record<string, unknown>;
    let racerId =
      typeof rec.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim() : `r${i + 1}`;
    while (seenIds.has(racerId)) {
      racerId = `${racerId}-${i + 1}`;
    }
    seenIds.add(racerId);

    const label =
      typeof rec.label === 'string' && rec.label.trim().length > 0
        ? rec.label.trim().slice(0, 18)
        : `Top ${i + 1}`;
    const color = isValidHexColor(rec.color)
      ? rec.color.trim().toUpperCase()
      : RACER_PALETTE[i % RACER_PALETTE.length]!;
    const accentColor = isValidHexColor(rec.accentColor)
      ? rec.accentColor.trim().toUpperCase()
      : undefined;
    const avatarUrl =
      typeof rec.avatarUrl === 'string' && rec.avatarUrl.trim().length > 0
        ? rec.avatarUrl.trim()
        : undefined;
    const hpDisplay = VALID_HP_DISPLAY.has(rec.hpDisplay as HpDisplayMode)
      ? (rec.hpDisplay as HpDisplayMode)
      : undefined;
    const radius = clampInt(rec.radius, MIN_BALL_RADIUS, MAX_BALL_RADIUS, DEFAULT_BALL_RADIUS);

    racers.push({
      id: racerId,
      label,
      color,
      accentColor,
      avatarUrl,
      hpDisplay,
      radius
    });
  }

  const rawRules =
    obj.rules && typeof obj.rules === 'object' && !Array.isArray(obj.rules)
      ? (obj.rules as Record<string, unknown>)
      : {};

  const rotationPattern: RotationPattern = VALID_PATTERNS.has(
    rawRules.rotationPattern as RotationPattern
  )
    ? (rawRules.rotationPattern as RotationPattern)
    : 'alternating';

  const rules: RingRulesConfig = {
    ringCount: clampInt(rawRules.ringCount, MIN_RING_COUNT, MAX_RING_COUNT, 10),
    ringThickness: clampInt(
      rawRules.ringThickness,
      MIN_RING_THICKNESS,
      MAX_RING_THICKNESS,
      DEFAULT_RING_THICKNESS
    ),
    gapAngleDeg: clampInt(rawRules.gapAngleDeg, MIN_GAP_DEG, MAX_GAP_DEG, 44),
    rotationSpeedDeg: clampInt(rawRules.rotationSpeedDeg, MIN_ROTATION_DEG, MAX_ROTATION_DEG, 58),
    rotationPattern,
    shrinkRings: typeof rawRules.shrinkRings === 'boolean' ? rawRules.shrinkRings : false,
    shrinkRatePxPerSec: clampNum(
      rawRules.shrinkRatePxPerSec,
      MIN_SHRINK_RATE,
      MAX_SHRINK_RATE,
      DEFAULT_SHRINK_RATE
    ),
    oppositeGap: typeof rawRules.oppositeGap === 'boolean' ? rawRules.oppositeGap : false,
    gravity: clampInt(rawRules.gravity, MIN_GRAVITY, MAX_GRAVITY, DEFAULT_GRAVITY),
    restitution: Number(
      clampNum(rawRules.restitution, MIN_RESTITUTION, MAX_RESTITUTION, DEFAULT_RESTITUTION).toFixed(
        2
      )
    ),
    ballCollisions:
      typeof rawRules.ballCollisions === 'boolean' ? rawRules.ballCollisions : true,
    maxBalls: clampInt(rawRules.maxBalls, MIN_MAX_BALLS, MAX_MAX_BALLS, DEFAULT_MAX_BALLS),
    maxBallSpeed: clampInt(
      rawRules.maxBallSpeed,
      MIN_MAX_SPEED,
      MAX_MAX_SPEED,
      DEFAULT_MAX_SPEED
    ),
    maxDurationSec: clampInt(
      rawRules.maxDurationSec,
      MIN_DURATION_SEC,
      MAX_DURATION_SEC,
      DEFAULT_DURATION_SEC
    )
  };

  return {
    ok: true,
    scenario: {
      id,
      name,
      description,
      isCustom,
      seed,
      mode,
      bounceRule,
      melodyId,
      ...(customAudioId ? { customAudioId } : {}),
      timbre,
      themeId,
      racers,
      rules
    }
  };
}
