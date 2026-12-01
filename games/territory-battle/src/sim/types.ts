import type { BallVisualConfig, HpDisplayMode } from '@games/core';

export const STAGE_WIDTH = 1080;
export const STAGE_HEIGHT = 1920;

export const ARENA_X = 60;
export const ARENA_Y = 400;
export const ARENA_SIZE = 960;

export const SIM_HZ = 120;

export const CELL_NEUTRAL = 0;
export const CELL_WALL = 255;

export const MAX_BALLS = 24;
export const MAX_PROJECTILES = 160;
export const MAX_STORED_AMMO = 2048;
export const ANTI_HOARD_MULTIPLIER_LIMIT = 4;
export const ANTI_HOARD_AMMO_THRESHOLD = 512;

export type TerritoryMode = 'pong-wars' | 'cannon-wheel' | 'rps-arena' | 'swarm-clash';
export type GridSize = 24 | 32 | 40 | 48;
export type MapLayout = 'split' | 'quadrants' | 'asymmetric' | 'pillars' | 'cross-walls';
export type PowerupKind = 'bomb' | 'split' | 'pierce' | 'giant';
export type WheelSector = 'x2' | 'add3' | 'release' | 'bomb';
export type RpsRule = 'conversion' | 'elimination';
export type EmblemId =
  | 'none'
  | 'crown'
  | 'star'
  | 'shield'
  | 'bolt'
  | 'rock'
  | 'paper'
  | 'scissors';
export type ThemeId = 'arcade-clash' | 'neon-grid' | 'imperial-gold' | 'arctic-front';

export interface TeamConfig extends BallVisualConfig {
  slot: number;
  emblem: EmblemId;
}

export interface TerritoryRulesConfig {
  gridSize: GridSize;
  mapLayout: MapLayout;
  ballsPerTeam: number;
  ballSpeed: number;
  powerupsEnabled: boolean;
  powerupIntervalSec: number;
  capitalCores: boolean;
  coreHp: number;
  underdogBoost: boolean;
  wheelSpeedDeg: number;
  unitsPerTeam: number;
  rpsRule: RpsRule;
  unitSpeed: number;
  unitHp: number;
  showEyes: boolean;
  dominationPct: number;
  maxDurationSec: number;
}

export interface ScenarioConfig {
  id: string;
  name: string;
  mode: 'preset' | 'custom';
  gameMode: TerritoryMode;
  seed: number;
  themeId: ThemeId;
  teams: TeamConfig[];
  rules: TerritoryRulesConfig;
}

export interface TerritoryGridState {
  size: GridSize;
  cellSize: number;
  cells: Uint8Array;
  totalPlayable: number;
}

export interface BallEntity {
  id: string;
  teamId: string;
  teamSlot: number;
  label: string;
  color: string;
  accentColor?: string;
  avatarUrl?: string;
  hpDisplay: HpDisplayMode;
  emblem: EmblemId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseRadius: number;
  baseSpeed: number;
  pierceTimer: number;
  giantTimer: number;
  trail: Array<{ x: number; y: number }>;
}

export interface ProjectileEntity {
  id: string;
  teamId: string;
  teamSlot: number;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  power: number;
  isBomb: boolean;
  ageSec: number;
}

export interface CoreEntity {
  teamId: string;
  teamSlot: number;
  label: string;
  color: string;
  accentColor?: string;
  avatarUrl?: string;
  hpDisplay: HpDisplayMode;
  emblem: EmblemId;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitFlash: number;
}

export interface TurretEntity {
  teamId: string;
  teamSlot: number;
  color: string;
  x: number;
  y: number;
  angleRad: number;
  sweepCenterRad: number;
  sweepAmplitudeRad: number;
  sweepPhase: number;
  fireCooldown: number;
}

export interface WheelEntity {
  teamId: string;
  teamSlot: number;
  color: string;
  x: number;
  y: number;
  radius: number;
  angleDeg: number;
  spinSpeedDeg: number;
  sectors: readonly WheelSector[];
  storedAmmo: number;
  queuedSalvo: number;
  consecutiveMultipliers: number;
  spinTimerSec: number;
  spinPeriodSec: number;
  lastSector: WheelSector | null;
  flashTimer: number;
  forcedRelease: boolean;
  alive: boolean;
}

export interface PowerupEntity {
  id: string;
  kind: PowerupKind;
  x: number;
  y: number;
  radius: number;
  ageSec: number;
}

export interface RpsUnitEntity {
  id: string;
  teamId: string;
  teamSlot: number;
  color: string;
  accentColor?: string;
  avatarUrl?: string;
  emblem: EmblemId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  convertFlash: number;
  convertCooldown: number;
  hp?: number;
  maxHp?: number;
  hitFlash?: number;
}

export interface TeamStats {
  teamId: string;
  teamSlot: number;
  label: string;
  color: string;
  emblem: EmblemId;
  cellCount: number;
  sharePct: number;
  captures: number;
  unitCount: number;
  coreHp: number;
  coreMaxHp: number;
  alive: boolean;
}

export type SimPhase = 'running' | 'finished';
export type FinishReason = 'domination' | 'last_core' | 'last_faction' | 'time_limit';

export interface MatchSummary {
  winnerId: string;
  winnerSlot: number;
  winnerLabel: string;
  winnerColor: string;
  reason: FinishReason;
  durationSec: number;
  winnerSharePct: number;
  standings: TeamStats[];
}

export type SimEvent =
  | {
      type: 'tile_capture';
      teamId: string;
      teamSlot: number;
      previousSlot: number;
      col: number;
      row: number;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'bomb_blast';
      teamId: string;
      teamSlot: number;
      x: number;
      y: number;
      radius: number;
      capturedCount: number;
      color: string;
    }
  | {
      type: 'powerup_spawn';
      kind: PowerupKind;
      x: number;
      y: number;
    }
  | {
      type: 'powerup_pickup';
      kind: PowerupKind;
      teamId: string;
      teamSlot: number;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'wheel_tick';
      teamId: string;
      teamSlot: number;
    }
  | {
      type: 'wheel_spin';
      teamId: string;
      teamSlot: number;
      sector: WheelSector;
      forced: boolean;
      storedAmmo: number;
    }
  | {
      type: 'turret_salvo';
      teamId: string;
      teamSlot: number;
      count: number;
      maxPower: number;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'core_hit';
      teamId: string;
      teamSlot: number;
      attackerSlot: number;
      hp: number;
      maxHp: number;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'core_destroyed';
      teamId: string;
      teamSlot: number;
      attackerSlot: number;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'unit_convert';
      winnerSlot: number;
      loserSlot: number;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'unit_eliminated';
      winnerSlot: number;
      loserSlot: number;
      x: number;
      y: number;
      color: string;
    }
  | {
      type: 'endgame_surge';
      remainingSlots: number[];
    }
  | {
      type: 'match_end';
      winnerId: string;
      winnerSlot: number;
      reason: FinishReason;
      durationSec: number;
    };

export interface SimState {
  tick: number;
  elapsedSec: number;
  phase: SimPhase;
  scenarioId: string;
  gameMode: TerritoryMode;
  themeId: ThemeId;
  showEyes: boolean;
  dominationPct: number;
  effectiveDominationPct: number;
  maxDurationSec: number;
  unitHp: number;
  rpsRule: RpsRule;
  endgameSurge: boolean;
  grid: TerritoryGridState;
  teams: TeamConfig[];
  balls: BallEntity[];
  projectiles: ProjectileEntity[];
  cores: CoreEntity[];
  turrets: TurretEntity[];
  wheels: WheelEntity[];
  powerups: PowerupEntity[];
  rpsUnits: RpsUnitEntity[];
  stats: Record<string, TeamStats>;
  summary: MatchSummary | null;
}
