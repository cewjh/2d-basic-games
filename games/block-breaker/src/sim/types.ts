import type { BallVisualConfig, HpDisplayMode } from '@games/core';

export const STAGE_WIDTH = 1080;
export const STAGE_HEIGHT = 1920;
export const SIM_HZ = 120;
export const MAX_BALL_DAMAGE = 1_000_000;

export const MIN_RACERS = 2;
export const MAX_RACERS = 4;
export const MIN_CLONE_CAP = 8;
export const MAX_CLONE_CAP = 32;
export const DEFAULT_CLONE_CAP = 24;
export const MIN_DURATION_SEC = 20;
export const MAX_DURATION_SEC = 180;
export const DEFAULT_DURATION_SEC = 75;
export const MIN_BALL_RADIUS = 14;
export const MAX_BALL_RADIUS = 42;
export const DEFAULT_BALL_RADIUS = 22;
export const DEFAULT_MAX_BALL_SPEED = 2400;
export const DEFAULT_GRAVITY = 880;

export type BallAbilityId =
  | 'speedy'
  | 'grower'
  | 'duplicator'
  | 'slammy'
  | 'splodey'
  | 'sticky'
  | 'lazer'
  | 'fibonacci';

export type LayoutMode = 'lanes-vertical' | 'lanes-stacked' | 'shared-pit';

export type BlockKind = 'normal' | 'armored' | 'bumper' | 'ramp';

export type RampOrientation = 'left' | 'right';

export type LayerPattern =
  | 'solid'
  | 'checker'
  | 'gate'
  | 'ramp-left'
  | 'ramp-right'
  | 'ramp-alternating'
  | 'bumper-pockets';

export interface RacerConfig extends BallVisualConfig {
  id: string;
  label: string;
  color: string;
  accentColor?: string;
  avatarUrl?: string;
  hpDisplay?: HpDisplayMode;
  primaryAbility: BallAbilityId;
  secondaryAbility?: BallAbilityId;
  radius?: number;
  initialSpeed?: number;
  initialDamage?: number;
}

export interface LayerSpec {
  rows: number;
  hp: number;
  kind: BlockKind;
  color: string;
  columns?: number;
  pattern?: LayerPattern;
  rampOrientation?: RampOrientation;
}

export interface CourseConfig {
  columns: number;
  brickHeight: number;
  brickGap: number;
  spawnZoneHeight: number;
  gravity: number;
  maxBallSpeed: number;
  maxBallsPerLane: number;
  maxDurationSec: number;
  ballCollisions: boolean;
  layers: LayerSpec[];
}

export interface ScenarioConfig {
  id: string;
  title: string;
  description: string;
  mode: 'preset' | 'custom';
  seed: number;
  layoutMode: LayoutMode;
  racers: RacerConfig[];
  course: CourseConfig;
}

export interface LaneBounds {
  laneIndex: number;
  racerIds: string[];
  viewportX: number;
  viewportY: number;
  viewportWidth: number;
  viewportHeight: number;
  worldWidth: number;
  worldHeight: number;
  finishY: number;
}

export interface BlockEntity {
  id: string;
  laneIndex: number;
  layerIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  kind: BlockKind;
  color: string;
  orientation?: RampOrientation;
  alive: boolean;
}

export interface BallEntity {
  id: string;
  racerId: string;
  laneIndex: number;
  label: string;
  color: string;
  secondaryColor?: string;
  accentColor?: string;
  avatarUrl?: string;
  hpDisplay: HpDisplayMode;
  primaryAbility: BallAbilityId;
  secondaryAbility?: BallAbilityId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseDamage: number;
  damageMultiplier: number;
  bounces: number;
  blockHits: number;
  fibPrev: number;
  fibCurr: number;
  duplicateTimer: number;
  bombTimer: number;
  stickyTimer: number;
  stickyTargetBlockId: string | null;
  stickyTickAccum: number;
  stickyLevel: number;
  laserAngle: number;
  laserTimer: number;
  laserInterval: number;
}

export interface BombProjectile {
  id: string;
  racerId: string;
  laneIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  blastRadius: number;
  damage: number;
  color: string;
  alive: boolean;
}

export interface LaserBeamState {
  racerId: string;
  laneIndex: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  ttl: number;
}

export interface LaneState {
  laneIndex: number;
  racerIds: string[];
  viewportX: number;
  viewportY: number;
  viewportWidth: number;
  viewportHeight: number;
  worldWidth: number;
  worldHeight: number;
  finishY: number;
  cameraY: number;
  blocks: BlockEntity[];
  balls: BallEntity[];
  bombs: BombProjectile[];
  beams: LaserBeamState[];
}

export type SimPhase = 'racing' | 'finished';

export interface RacerStats {
  racerId: string;
  label: string;
  color: string;
  secondaryColor?: string;
  primaryAbility: BallAbilityId;
  secondaryAbility?: BallAbilityId;
  activeBalls: number;
  blocksBroken: number;
  totalDamage: number;
  maxY: number;
  progress: number;
  currentDamage: number;
  bounces: number;
}

export interface RaceSummary {
  winnerId: string;
  winnerLabel: string;
  finishReason: 'finish_line' | 'timeout';
  durationSec: number;
  ticks: number;
  rankings: RacerStats[];
}

export type SimEvent =
  | {
      type: 'wall_bounce';
      laneIndex: number;
      racerId: string;
      x: number;
      y: number;
      intensity: number;
    }
  | {
      type: 'block_hit';
      laneIndex: number;
      racerId: string;
      blockId: string;
      layerIndex: number;
      kind: BlockKind;
      x: number;
      y: number;
      damage: number;
      combo: number;
    }
  | {
      type: 'block_break';
      laneIndex: number;
      racerId: string;
      blockId: string;
      layerIndex: number;
      kind: BlockKind;
      color: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      type: 'ball_clone';
      laneIndex: number;
      racerId: string;
      x: number;
      y: number;
      totalBalls: number;
    }
  | {
      type: 'swarm_overflow';
      laneIndex: number;
      racerId: string;
      x: number;
      y: number;
      damageMultiplier: number;
    }
  | {
      type: 'bomb_drop';
      laneIndex: number;
      racerId: string;
      x: number;
      y: number;
    }
  | {
      type: 'bomb_explode';
      laneIndex: number;
      racerId: string;
      x: number;
      y: number;
      blastRadius: number;
      damage: number;
    }
  | {
      type: 'sticky_attach';
      laneIndex: number;
      racerId: string;
      blockId: string;
      x: number;
      y: number;
      stickyLevel: number;
    }
  | {
      type: 'sticky_tick';
      laneIndex: number;
      racerId: string;
      blockId: string;
      x: number;
      y: number;
      damage: number;
    }
  | {
      type: 'laser_hit';
      laneIndex: number;
      racerId: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      damage: number;
      color: string;
    }
  | {
      type: 'race_finish';
      winnerId: string;
      winnerLabel: string;
      finishReason: 'finish_line' | 'timeout';
      durationSec: number;
    };

export interface SimState {
  scenarioId: string;
  scenarioTitle: string;
  seed: number;
  layoutMode: LayoutMode;
  effectiveLayoutMode: LayoutMode;
  phase: SimPhase;
  tick: number;
  elapsedSec: number;
  maxDurationSec: number;
  lanes: LaneState[];
  stats: Record<string, RacerStats>;
  winnerId: string | null;
  summary: RaceSummary | null;
}
