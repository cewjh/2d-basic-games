import type { BallVisualConfig, HpDisplayMode } from '@games/core';

export type WeaponId =
  | 'sword'
  | 'dagger'
  | 'spear'
  | 'shield'
  | 'scythe'
  | 'bow'
  | 'staff'
  | 'unarmed';

export type WeaponKind =
  | 'melee'
  | 'reflect'
  | 'melee_dot'
  | 'ranged'
  | 'ranged_aoe'
  | 'contact';

export type WeaponMode = 'fixed' | 'pickup';
export type GameMode = '1v1' | 'battle-royale' | 'teamfight' | 'boss-raid' | 'custom';
export type MatchPhase = 'intro_wheel' | 'countdown' | 'fighting' | 'finished';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  color: string;
  kind: WeaponKind;
  baseDamage: number;
  baseSpinSpeed: number;
  baseReach: number;
  bladeWidth: number;
  baseArcWidth: number;
  fireIntervalSec: number;
  projectileSpeed: number;
  projectileRadius: number;
  baseBlastRadius: number;
}

export interface FighterConfig extends BallVisualConfig {
  weaponId: WeaponId;
  maxHp: number;
  radiusScale?: number;
}

export interface ArenaConfig {
  initialSize: number;
  minSize: number;
  gravityEnabled: boolean;
  shrinkArena: boolean;
  shrinkRate: number;
}

export interface ScenarioConfig {
  id: string;
  name: string;
  description: string;
  mode: GameMode;
  seed: number;
  weaponMode: WeaponMode;
  introWheel: boolean;
  maxDurationSec?: number;
  arena: ArenaConfig;
  fighters: FighterConfig[];
}

export interface ArenaBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  centerX: number;
  centerY: number;
  size: number;
  initialSize: number;
  minSize: number;
  gravityEnabled: boolean;
  shrinkArena: boolean;
  shrinkRate: number;
}

export interface FighterScaling {
  damageBonus: number;
  spinBonus: number;
  reachBonus: number;
  arcWidthBonus: number;
  poisonStackBonus: number;
  volleyBonus: number;
  blastRadiusBonus: number;
  maxSpeedBonus: number;
  damageCapBonus: number;
  scaleCount: number;
}

export interface FighterMatchStats {
  fighterId: string;
  label: string;
  team: string;
  weaponId: WeaponId;
  damageDealt: number;
  damageTaken: number;
  hitsLanded: number;
  parries: number;
  kos: number;
  poisonDamageDealt: number;
  projectilesReflected: number;
  finalHp: number;
  maxHp: number;
  alive: boolean;
}

export interface FighterState {
  id: string;
  label: string;
  team: string;
  color: string;
  accentColor?: string;
  avatarUrl?: string;
  hpDisplay?: HpDisplayMode;
  weaponId: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  weaponAngle: number;
  prevWeaponAngle: number;
  spinDir: 1 | -1;
  fireCooldownSec: number;
  hitFlashSec: number;
  poisonStacks: number;
  poisonTickTimerSec: number;
  poisonSourceId: string | null;
  scaling: FighterScaling;
  stats: FighterMatchStats;
}

export interface ProjectileState {
  id: string;
  kind: 'arrow' | 'fireball';
  ownerId: string;
  team: string;
  color: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  blastRadius: number;
  reflectedCount: number;
  ageSec: number;
}

export interface ArenaPickup {
  id: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  radius: number;
  spawnTimeSec: number;
}

export interface IntroWheelEntry {
  fighterId: string;
  fighterLabel: string;
  targetWeaponId: WeaponId;
  revealTimeSec: number;
  revealed: boolean;
}

export interface IntroWheelState {
  active: boolean;
  elapsedSec: number;
  durationSec: number;
  wheelAngle: number;
  lastSegmentIndex: number;
  entries: IntroWheelEntry[];
}

export interface MatchSummary {
  winnerId: string | null;
  winnerTeam: string | null;
  winnerLabel: string;
  reason: 'ko' | 'timeout';
  durationSec: number;
  totalTicks: number;
  leadChanges: number;
  statsPerFighter: Record<string, FighterMatchStats>;
}

export type SimEvent =
  | { type: 'bounce'; fighterId: string; x: number; y: number; intensity: number }
  | { type: 'parry'; fighterAId: string; fighterBId: string; x: number; y: number; reflected?: boolean }
  | {
      type: 'hit';
      attackerId: string;
      victimId: string;
      weaponId: WeaponId;
      damage: number;
      x: number;
      y: number;
      reflected?: boolean;
    }
  | {
      type: 'poison_tick';
      sourceId: string;
      victimId: string;
      damage: number;
      stacks: number;
      x: number;
      y: number;
    }
  | { type: 'projectile_fire'; ownerId: string; kind: 'arrow' | 'fireball'; x: number; y: number; count: number }
  | {
      type: 'projectile_reflect';
      reflectorId: string;
      projectileId: string;
      x: number;
      y: number;
      reflectedCount: number;
    }
  | { type: 'explosion'; ownerId: string; x: number; y: number; radius: number; damage: number }
  | { type: 'pickup_spawn'; pickupId: string; weaponId: WeaponId; x: number; y: number }
  | { type: 'pickup'; fighterId: string; weaponId: WeaponId; x: number; y: number }
  | { type: 'wheel_tick'; segmentIndex: number }
  | { type: 'wheel_lock'; fighterId: string; weaponId: WeaponId }
  | { type: 'ko'; killerId: string | null; victimId: string; x: number; y: number }
  | { type: 'phase_change'; from: MatchPhase; to: MatchPhase }
  | { type: 'match_end'; winnerId: string | null; winnerTeam: string | null; reason: 'ko' | 'timeout' };

export interface SimState {
  tick: number;
  elapsedSec: number;
  fightElapsedSec: number;
  phase: MatchPhase;
  countdownRemainingSec: number;
  hitstopRemainingSec: number;
  arena: ArenaBounds;
  fighters: FighterState[];
  projectiles: ProjectileState[];
  pickups: ArenaPickup[];
  introWheel: IntroWheelState | null;
  leadChanges: number;
  summary: MatchSummary | null;
  scenario: ScenarioConfig;
}
