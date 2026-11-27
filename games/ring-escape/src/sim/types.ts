import type { NoteTimbre } from '@games/audio';
import type { BallVisualConfig, HpDisplayMode } from '@games/core';

export const STAGE_WIDTH = 1080;
export const STAGE_HEIGHT = 1920;
export const ARENA_CENTER_X = 540;
export const ARENA_CENTER_Y = 940;
export const MAX_OUTER_RADIUS = 456;
export const MIN_INNER_RADIUS = 95;
export const SIM_HZ = 120;

export const MIN_RING_COUNT = 1;
export const MAX_RING_COUNT = 16;
export const MIN_RING_THICKNESS = 8;
export const MAX_RING_THICKNESS = 20;
export const DEFAULT_RING_THICKNESS = 12;

export const MIN_GAP_DEG = 18;
export const MAX_GAP_DEG = 90;
export const MIN_ROTATION_DEG = 15;
export const MAX_ROTATION_DEG = 160;

export const MIN_SHRINK_RATE = 0;
export const MAX_SHRINK_RATE = 30;
export const DEFAULT_SHRINK_RATE = 12;

export const MIN_GRAVITY = 0;
export const MAX_GRAVITY = 1400;
export const DEFAULT_GRAVITY = 520;

export const MIN_RESTITUTION = 0.85;
export const MAX_RESTITUTION = 1.12;
export const DEFAULT_RESTITUTION = 1.0;

export const MIN_BALL_RADIUS = 12;
export const MAX_BALL_RADIUS = 38;
export const DEFAULT_BALL_RADIUS = 18;

export const MIN_MAX_BALLS = 4;
export const MAX_MAX_BALLS = 36;
export const DEFAULT_MAX_BALLS = 24;

export const MIN_MAX_SPEED = 600;
export const MAX_MAX_SPEED = 2600;
export const DEFAULT_MAX_SPEED = 1850;

export const MIN_DURATION_SEC = 15;
export const MAX_DURATION_SEC = 180;
export const DEFAULT_DURATION_SEC = 60;

export const RACER_PALETTE = [
  '#22D3EE',
  '#FF4D2E',
  '#FACC15',
  '#A855F7',
  '#10B981',
  '#F97316',
  '#38BDF8',
  '#F43F5E'
] as const;

export type GameMode = 'escape' | 'race' | 'elimination';
export type BounceRule = 'classic' | 'grow' | 'turbo' | 'split';
export type RotationPattern = 'alternating' | 'same' | 'accelerating';
export type MelodyId = 'pentatonic' | 'ode-to-joy' | 'fur-elise' | 'canon-d' | 'mountain-king';
export type ThemeId = 'neon-prism' | 'amber-forge' | 'arctic-ice' | 'solar-gold';

export const GAME_MODE_LIMITS: Record<GameMode, { minRacers: number; maxRacers: number }> = {
  escape: { minRacers: 1, maxRacers: 4 },
  race: { minRacers: 2, maxRacers: 6 },
  elimination: { minRacers: 2, maxRacers: 8 }
};

export interface RacerConfig extends BallVisualConfig {
  radius?: number;
}

export interface RingRulesConfig {
  ringCount: number;
  ringThickness: number;
  gapAngleDeg: number;
  rotationSpeedDeg: number;
  rotationPattern: RotationPattern;
  shrinkRings: boolean;
  shrinkRatePxPerSec: number;
  oppositeGap: boolean;
  gravity: number;
  restitution: number;
  ballCollisions: boolean;
  maxBalls: number;
  maxBallSpeed: number;
  maxDurationSec: number;
}

export interface ScenarioConfig {
  id: string;
  name: string;
  description?: string;
  isCustom?: boolean;
  seed: number;
  mode: GameMode;
  bounceRule: BounceRule;
  melodyId: MelodyId;
  customAudioId?: string;
  timbre: NoteTimbre;
  themeId: ThemeId;
  racers: RacerConfig[];
  rules: RingRulesConfig;
}

export interface RingEntity {
  id: number;
  index: number;
  radius: number;
  thickness: number;
  gapAngle: number;
  gapWidthRad: number;
  oppositeGap: boolean;
  angularVel: number;
  broken: boolean;
  hitFlash: number;
}

export interface BallEntity {
  id: number;
  racerId: string;
  label: string;
  color: string;
  accentColor?: string;
  avatarUrl?: string;
  hpDisplay: HpDisplayMode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  active: boolean;
  escaped: boolean;
  eliminated: boolean;
  ringsCleared: number;
  bounces: number;
  hitFlash: number;
  isClone: boolean;
}

export interface RacerStats {
  racerId: string;
  label: string;
  color: string;
  ringsCleared: number;
  bounces: number;
  activeBallCount: number;
  escaped: boolean;
  eliminated: boolean;
  finishTimeSec: number | null;
  survivedSec: number;
  maxDistance: number;
}

export type SimPhase = 'running' | 'finished';
export type FinishReason = 'escaped' | 'last_survivor' | 'timeout';

export interface RacerRanking {
  racerId: string;
  label: string;
  color: string;
  ringsCleared: number;
  bounces: number;
  escaped: boolean;
  eliminated: boolean;
  survivedSec: number;
}

export interface MatchSummary {
  winnerId: string | null;
  winnerLabel: string;
  finishReason: FinishReason;
  durationSec: number;
  rankings: RacerRanking[];
}

export type SimEvent =
  | {
      type: 'ring_bounce';
      ballId: number;
      racerId: string;
      ringId: number;
      ringIndex: number;
      x: number;
      y: number;
      intensity: number;
      color: string;
    }
  | {
      type: 'lip_bounce';
      ballId: number;
      racerId: string;
      ringId: number;
      ringIndex: number;
      x: number;
      y: number;
      intensity: number;
      color: string;
    }
  | {
      type: 'ball_collide';
      ballAId: number;
      ballBId: number;
      x: number;
      y: number;
      intensity: number;
    }
  | {
      type: 'ring_break';
      ballId: number;
      racerId: string;
      ringId: number;
      ringIndex: number;
      ringRadius: number;
      gapAngle: number;
      gapWidthRad: number;
      oppositeGap: boolean;
      color: string;
    }
  | {
      type: 'ball_split';
      parentBallId: number;
      childBallId: number;
      racerId: string;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'swarm_boost';
      racerId: string;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'ball_eliminated';
      ballId: number;
      racerId: string;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'match_end';
      winnerId: string | null;
      winnerLabel: string;
      finishReason: FinishReason;
    };

export interface SimState {
  tick: number;
  elapsedSec: number;
  phase: SimPhase;
  mode: GameMode;
  bounceRule: BounceRule;
  melodyId: MelodyId;
  customAudioId?: string;
  timbre: NoteTimbre;
  themeId: ThemeId;
  centerX: number;
  centerY: number;
  ringsTotal: number;
  ringsRemaining: number;
  rings: RingEntity[];
  balls: BallEntity[];
  stats: Record<string, RacerStats>;
  summary: MatchSummary | null;
}
