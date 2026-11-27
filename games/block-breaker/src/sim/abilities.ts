import { MAX_BALL_DAMAGE, type BallAbilityId, type BallEntity, type RacerConfig } from './types';

export interface AbilitySpec {
  id: BallAbilityId;
  labelTr: string;
  displayName: string;
  color: string;
  accentColor: string;
  prefix: string;
  suffix: string;
  baseSpeed: number;
  baseDamage: number;
  summaryTr: string;
}

export const ABILITY_IDS: readonly BallAbilityId[] = [
  'speedy',
  'grower',
  'duplicator',
  'slammy',
  'splodey',
  'sticky',
  'lazer',
  'fibonacci'
] as const;

export const ABILITY_SPECS: Record<BallAbilityId, AbilitySpec> = {
  speedy: {
    id: 'speedy',
    labelTr: 'Hızlı',
    displayName: 'Speedy',
    color: '#EF4444',
    accentColor: '#FCA5A5',
    prefix: 'Speedy',
    suffix: 'speed',
    baseSpeed: 640,
    baseDamage: 2,
    summaryTr: 'Her sekmede hızlanır.'
  },
  grower: {
    id: 'grower',
    labelTr: 'Büyüyen',
    displayName: 'Grower',
    color: '#22C55E',
    accentColor: '#86EFAC',
    prefix: 'Grow',
    suffix: 'grow',
    baseSpeed: 480,
    baseDamage: 2,
    summaryTr: 'Sekmede büyür ve güçlenir.'
  },
  duplicator: {
    id: 'duplicator',
    labelTr: 'Çoğalan',
    displayName: 'Duplicator',
    color: '#EC4899',
    accentColor: '#F9A8D4',
    prefix: 'Dupli',
    suffix: 'dupe',
    baseSpeed: 500,
    baseDamage: 1,
    summaryTr: 'Düzenli aralıkla ikiye bölünür.'
  },
  slammy: {
    id: 'slammy',
    labelTr: 'Çekiç',
    displayName: 'Slammy',
    color: '#D97706',
    accentColor: '#FCD34D',
    prefix: 'Slam',
    suffix: 'slam',
    baseSpeed: 490,
    baseDamage: 3,
    summaryTr: 'Her sekmede kalıcı hasar kazanır.'
  },
  splodey: {
    id: 'splodey',
    labelTr: 'Bombacı',
    displayName: 'Splodey',
    color: '#F97316',
    accentColor: '#FDBA74',
    prefix: 'Splode',
    suffix: 'splode',
    baseSpeed: 485,
    baseDamage: 2,
    summaryTr: 'Alan hasarlı bombalar bırakır.'
  },
  sticky: {
    id: 'sticky',
    labelTr: 'Yapışkan',
    displayName: 'Sticky',
    color: '#06B6D4',
    accentColor: '#67E8F9',
    prefix: 'Sticky',
    suffix: 'stick',
    baseSpeed: 470,
    baseDamage: 2,
    summaryTr: 'Bloklara yapışıp seri hasar verir.'
  },
  lazer: {
    id: 'lazer',
    labelTr: 'Lazer',
    displayName: 'Lazer',
    color: '#3B82F6',
    accentColor: '#93C5FD',
    prefix: 'Lazer',
    suffix: 'lazer',
    baseSpeed: 475,
    baseDamage: 2,
    summaryTr: 'Dönen lazer ışını ateşler.'
  },
  fibonacci: {
    id: 'fibonacci',
    labelTr: 'Fibonacci',
    displayName: 'Fibonacci',
    color: '#84CC16',
    accentColor: '#BEF264',
    prefix: 'Fibo',
    suffix: 'nacci',
    baseSpeed: 505,
    baseDamage: 1,
    summaryTr: 'Hasarı Fibonacci dizisiyle katlar.'
  }
};

export const RACER_PALETTE: readonly string[] = [
  '#EF4444',
  '#3B82F6',
  '#22C55E',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
  '#A855F7',
  '#84CC16'
];

const FUSION_OVERRIDES: Record<string, string> = {
  'slammy+speedy': 'Speedyslam',
  'duplicator+splodey': 'Duplisplode',
  'fibonacci+speedy': 'Speedonacci',
  'duplicator+lazer': 'Duplilazer',
  'slammy+sticky': 'Stickyslam',
  'grower+speedy': 'Speedygrow'
};

export function hasAbility(
  racer: Pick<RacerConfig, 'primaryAbility' | 'secondaryAbility'>,
  abilityId: BallAbilityId
): boolean {
  return racer.primaryAbility === abilityId || racer.secondaryAbility === abilityId;
}

export function isFusion(
  racer: Pick<RacerConfig, 'primaryAbility' | 'secondaryAbility'>
): boolean {
  return Boolean(racer.secondaryAbility && racer.secondaryAbility !== racer.primaryAbility);
}

export function resolveFusionName(
  primary: BallAbilityId,
  secondary?: BallAbilityId
): string {
  if (!secondary || secondary === primary) {
    return ABILITY_SPECS[primary].displayName;
  }

  const pairKey = [primary, secondary].sort().join('+');
  const override = FUSION_OVERRIDES[pairKey];
  if (override) {
    return override;
  }

  const pSpec = ABILITY_SPECS[primary];
  const sSpec = ABILITY_SPECS[secondary];
  return `${pSpec.prefix}${sSpec.suffix}`;
}

export function computeBallEffectiveDamage(
  ball: Pick<BallEntity, 'primaryAbility' | 'secondaryAbility' | 'baseDamage' | 'damageMultiplier' | 'fibCurr'>
): number {
  const hasFib = hasAbility(ball, 'fibonacci');
  const raw = hasFib
    ? ball.fibCurr + Math.max(0, ball.baseDamage - 1)
    : ball.baseDamage;
  const scaled = Math.round(raw * ball.damageMultiplier);
  if (!Number.isFinite(scaled)) {
    return MAX_BALL_DAMAGE;
  }
  return Math.max(1, Math.min(MAX_BALL_DAMAGE, scaled));
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`;
  }
  return String(Math.round(value));
}
