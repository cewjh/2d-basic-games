import { ABILITY_IDS, ABILITY_SPECS, RACER_PALETTE, resolveFusionName } from './abilities';
import {
  DEFAULT_BALL_RADIUS,
  DEFAULT_CLONE_CAP,
  DEFAULT_DURATION_SEC,
  DEFAULT_GRAVITY,
  DEFAULT_MAX_BALL_SPEED,
  MAX_BALL_RADIUS,
  MAX_CLONE_CAP,
  MAX_DURATION_SEC,
  MAX_RACERS,
  MIN_BALL_RADIUS,
  MIN_CLONE_CAP,
  MIN_DURATION_SEC,
  MIN_RACERS,
  type BallAbilityId,
  type BlockKind,
  type CourseConfig,
  type LayerPattern,
  type LayerSpec,
  type LayoutMode,
  type RacerConfig,
  type RampOrientation,
  type ScenarioConfig
} from './types';

const ABILITY_SET = new Set<string>(ABILITY_IDS);
const LAYOUT_SET = new Set<string>(['lanes-vertical', 'lanes-stacked', 'shared-pit']);
const KIND_SET = new Set<string>(['normal', 'armored', 'bumper', 'ramp']);
const PATTERN_SET = new Set<string>([
  'solid',
  'checker',
  'gate',
  'ramp-left',
  'ramp-right',
  'ramp-alternating',
  'bumper-pockets'
]);
const HP_DISPLAY_SET = new Set<string>(['center', 'badge', 'ring']);

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(clampNum(value, fallback, min, max));
}

function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function cloneScenario(scenario: ScenarioConfig): ScenarioConfig {
  return {
    ...scenario,
    racers: scenario.racers.map((r) => ({ ...r })),
    course: {
      ...scenario.course,
      layers: scenario.course.layers.map((layer) => ({ ...layer }))
    }
  };
}

function normalizeRacer(raw: unknown, index: number, usedIds: Set<string>): RacerConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const primaryRaw = typeof obj.primaryAbility === 'string' ? obj.primaryAbility : 'speedy';
  const primaryAbility: BallAbilityId = ABILITY_SET.has(primaryRaw)
    ? (primaryRaw as BallAbilityId)
    : 'speedy';

  const secondaryRaw = typeof obj.secondaryAbility === 'string' ? obj.secondaryAbility : undefined;
  const secondaryAbility: BallAbilityId | undefined =
    secondaryRaw && ABILITY_SET.has(secondaryRaw) && secondaryRaw !== primaryAbility
      ? (secondaryRaw as BallAbilityId)
      : undefined;

  let id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 48)
      : `racer-${index + 1}`;
  while (usedIds.has(id)) {
    id = `${id}-${index + 1}`;
  }
  usedIds.add(id);

  const defaultName = resolveFusionName(primaryAbility, secondaryAbility);
  const label =
    typeof obj.label === 'string' && obj.label.trim().length > 0
      ? obj.label.trim().slice(0, 28)
      : defaultName;

  const spec = ABILITY_SPECS[primaryAbility];
  const fallbackColor = spec.color || RACER_PALETTE[index % RACER_PALETTE.length]!;
  const color = isValidHexColor(obj.color) ? obj.color.trim() : fallbackColor;
  const accentColor = isValidHexColor(obj.accentColor)
    ? obj.accentColor.trim()
    : secondaryAbility
      ? ABILITY_SPECS[secondaryAbility].color
      : spec.accentColor;

  const avatarUrl =
    typeof obj.avatarUrl === 'string' && obj.avatarUrl.trim().length > 0
      ? obj.avatarUrl.trim()
      : undefined;

  const hpDisplay =
    typeof obj.hpDisplay === 'string' && HP_DISPLAY_SET.has(obj.hpDisplay)
      ? (obj.hpDisplay as RacerConfig['hpDisplay'])
      : undefined;

  const radius =
    typeof obj.radius === 'number' && Number.isFinite(obj.radius)
      ? Math.round(clampNum(obj.radius, DEFAULT_BALL_RADIUS, MIN_BALL_RADIUS, MAX_BALL_RADIUS))
      : DEFAULT_BALL_RADIUS;

  const initialSpeed =
    typeof obj.initialSpeed === 'number' && Number.isFinite(obj.initialSpeed)
      ? Math.round(clampNum(obj.initialSpeed, spec.baseSpeed, 260, 1400))
      : undefined;

  const initialDamage =
    typeof obj.initialDamage === 'number' && Number.isFinite(obj.initialDamage)
      ? Math.round(clampNum(obj.initialDamage, spec.baseDamage, 1, 500))
      : undefined;

  return {
    id,
    label,
    color,
    accentColor,
    avatarUrl,
    hpDisplay,
    primaryAbility,
    secondaryAbility,
    radius,
    initialSpeed,
    initialDamage
  };
}

function normalizeLayer(raw: unknown, index: number): LayerSpec | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const kind: BlockKind =
    typeof obj.kind === 'string' && KIND_SET.has(obj.kind)
      ? (obj.kind as BlockKind)
      : 'normal';

  const pattern: LayerPattern | undefined =
    typeof obj.pattern === 'string' && PATTERN_SET.has(obj.pattern)
      ? (obj.pattern as LayerPattern)
      : 'solid';

  const rampOrientation: RampOrientation | undefined =
    obj.rampOrientation === 'left' || obj.rampOrientation === 'right'
      ? obj.rampOrientation
      : undefined;

  const defaultColors = ['#38BDF8', '#22C55E', '#F59E0B', '#EC4899', '#EF4444'];
  const color = isValidHexColor(obj.color)
    ? obj.color.trim()
    : defaultColors[index % defaultColors.length]!;

  const columns =
    typeof obj.columns === 'number' && Number.isFinite(obj.columns)
      ? clampInt(obj.columns, 5, 2, 14)
      : undefined;

  return {
    rows: clampInt(obj.rows, 3, 1, 8),
    hp: clampInt(obj.hp, 24, 1, 500_000),
    kind,
    color,
    columns,
    pattern,
    rampOrientation
  };
}

export function normalizeScenario(
  raw: unknown
): { ok: true; scenario: ScenarioConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Senaryo nesnesi geçersiz.' };
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.racers)) {
    return { ok: false, error: 'Yarışçı listesi bulunamadı.' };
  }

  const usedIds = new Set<string>();
  const racers: RacerConfig[] = [];
  for (let i = 0; i < obj.racers.length && racers.length < MAX_RACERS; i += 1) {
    const normalized = normalizeRacer(obj.racers[i], i, usedIds);
    if (normalized) {
      racers.push(normalized);
    }
  }

  if (racers.length < MIN_RACERS) {
    return { ok: false, error: `En az ${MIN_RACERS} yarışçı gerekli.` };
  }

  const rawLayout = typeof obj.layoutMode === 'string' ? obj.layoutMode : 'lanes-vertical';
  let layoutMode: LayoutMode = LAYOUT_SET.has(rawLayout)
    ? (rawLayout as LayoutMode)
    : 'lanes-vertical';

  // Graceful fallback: stacked layout only supports 2 racers
  if (layoutMode === 'lanes-stacked' && racers.length !== 2) {
    layoutMode = 'lanes-vertical';
  }

  const rawCourse =
    obj.course && typeof obj.course === 'object' && !Array.isArray(obj.course)
      ? (obj.course as Record<string, unknown>)
      : {};

  const rawLayers = Array.isArray(rawCourse.layers) ? rawCourse.layers : [];
  const layers: LayerSpec[] = [];
  for (let i = 0; i < rawLayers.length && layers.length < 24; i += 1) {
    const normalized = normalizeLayer(rawLayers[i], i);
    if (normalized) {
      layers.push(normalized);
    }
  }

  if (layers.length === 0) {
    layers.push(
      { rows: 3, hp: 18, kind: 'normal', color: '#38BDF8', pattern: 'solid' },
      { rows: 3, hp: 50, kind: 'normal', color: '#22C55E', pattern: 'solid' },
      { rows: 3, hp: 120, kind: 'normal', color: '#EF4444', pattern: 'solid' }
    );
  }

  const course: CourseConfig = {
    columns: clampInt(rawCourse.columns, 5, 2, 14),
    brickHeight: clampInt(rawCourse.brickHeight, 34, 18, 64),
    brickGap: clampInt(rawCourse.brickGap, 6, 2, 16),
    spawnZoneHeight: clampInt(rawCourse.spawnZoneHeight, 148, 80, 260),
    gravity: clampNum(rawCourse.gravity, DEFAULT_GRAVITY, 200, 1800),
    maxBallSpeed: clampNum(rawCourse.maxBallSpeed, DEFAULT_MAX_BALL_SPEED, 800, 4200),
    maxBallsPerLane: clampInt(
      rawCourse.maxBallsPerLane,
      DEFAULT_CLONE_CAP,
      MIN_CLONE_CAP,
      MAX_CLONE_CAP
    ),
    maxDurationSec: clampInt(
      rawCourse.maxDurationSec,
      DEFAULT_DURATION_SEC,
      MIN_DURATION_SEC,
      MAX_DURATION_SEC
    ),
    ballCollisions:
      typeof rawCourse.ballCollisions === 'boolean'
        ? rawCourse.ballCollisions
        : layoutMode === 'shared-pit',
    layers
  };

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 64)
      : 'custom-race';
  const title =
    typeof obj.title === 'string' && obj.title.trim().length > 0
      ? obj.title.trim().slice(0, 48)
      : 'Özel Yarış';
  const description =
    typeof obj.description === 'string' ? obj.description.trim().slice(0, 160) : '';
  const mode: 'preset' | 'custom' = obj.mode === 'preset' ? 'preset' : 'custom';

  const rawSeed = typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed : 20260501;
  const seed = Math.max(1, Math.floor(Math.abs(rawSeed)) >>> 0);

  return {
    ok: true,
    scenario: {
      id,
      title,
      description,
      mode,
      seed,
      layoutMode,
      racers,
      course
    }
  };
}
