import type { FighterScaling, FighterState, WeaponId, WeaponSpec } from './types';

export const WEAPON_IDS: readonly WeaponId[] = [
  'sword',
  'dagger',
  'spear',
  'shield',
  'scythe',
  'bow',
  'staff',
  'unarmed'
];

export const ARMED_WEAPON_IDS: readonly WeaponId[] = [
  'sword',
  'dagger',
  'spear',
  'shield',
  'scythe',
  'bow',
  'staff'
];

export const WEAPON_SPECS: Readonly<Record<WeaponId, WeaponSpec>> = {
  sword: {
    id: 'sword',
    name: 'Sword',
    color: '#FF6464',
    kind: 'melee',
    baseDamage: 4,
    baseSpinSpeed: 3.4,
    baseReach: 74,
    bladeWidth: 16,
    baseArcWidth: 0,
    fireIntervalSec: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    baseBlastRadius: 0
  },
  dagger: {
    id: 'dagger',
    name: 'Dagger',
    color: '#22C55E',
    kind: 'melee',
    baseDamage: 2,
    baseSpinSpeed: 5.5,
    baseReach: 46,
    bladeWidth: 12,
    baseArcWidth: 0,
    fireIntervalSec: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    baseBlastRadius: 0
  },
  spear: {
    id: 'spear',
    name: 'Spear',
    color: '#06B6D4',
    kind: 'melee',
    baseDamage: 3,
    baseSpinSpeed: 3.0,
    baseReach: 92,
    bladeWidth: 11,
    baseArcWidth: 0,
    fireIntervalSec: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    baseBlastRadius: 0
  },
  shield: {
    id: 'shield',
    name: 'Shield',
    color: '#D97706',
    kind: 'reflect',
    baseDamage: 0,
    baseSpinSpeed: 2.4,
    baseReach: 20,
    bladeWidth: 14,
    baseArcWidth: 1.15,
    fireIntervalSec: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    baseBlastRadius: 0
  },
  scythe: {
    id: 'scythe',
    name: 'Scythe',
    color: '#A855F7',
    kind: 'melee_dot',
    baseDamage: 3,
    baseSpinSpeed: 3.1,
    baseReach: 80,
    bladeWidth: 18,
    baseArcWidth: 0,
    fireIntervalSec: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    baseBlastRadius: 0
  },
  bow: {
    id: 'bow',
    name: 'Bow',
    color: '#EAB308',
    kind: 'ranged',
    baseDamage: 2,
    baseSpinSpeed: 2.2,
    baseReach: 32,
    bladeWidth: 10,
    baseArcWidth: 0,
    fireIntervalSec: 1.0,
    projectileSpeed: 760,
    projectileRadius: 8,
    baseBlastRadius: 0
  },
  staff: {
    id: 'staff',
    name: 'Staff',
    color: '#3B82F6',
    kind: 'ranged_aoe',
    baseDamage: 3,
    baseSpinSpeed: 2.0,
    baseReach: 42,
    bladeWidth: 12,
    baseArcWidth: 0,
    fireIntervalSec: 1.25,
    projectileSpeed: 540,
    projectileRadius: 14,
    baseBlastRadius: 68
  },
  unarmed: {
    id: 'unarmed',
    name: 'Unarmed',
    color: '#CBD5E1',
    kind: 'contact',
    baseDamage: 2,
    baseSpinSpeed: 0,
    baseReach: 0,
    bladeWidth: 0,
    baseArcWidth: 0,
    fireIntervalSec: 0,
    projectileSpeed: 0,
    projectileRadius: 0,
    baseBlastRadius: 0
  }
};

export function createInitialScaling(): FighterScaling {
  return {
    damageBonus: 0,
    spinBonus: 0,
    reachBonus: 0,
    arcWidthBonus: 0,
    poisonStackBonus: 0,
    volleyBonus: 0,
    blastRadiusBonus: 0,
    maxSpeedBonus: 0,
    damageCapBonus: 0,
    scaleCount: 0
  };
}

export function getWeaponSpec(weaponId: WeaponId): WeaponSpec {
  return WEAPON_SPECS[weaponId];
}

export function isMeleeWeapon(weaponId: WeaponId): boolean {
  const kind = WEAPON_SPECS[weaponId].kind;
  return kind === 'melee' || kind === 'melee_dot';
}

export function getEffectiveDamage(fighter: Pick<FighterState, 'weaponId' | 'scaling'>): number {
  const spec = WEAPON_SPECS[fighter.weaponId];
  return spec.baseDamage + fighter.scaling.damageBonus;
}

export function getEffectiveSpinSpeed(fighter: Pick<FighterState, 'weaponId' | 'scaling'>): number {
  const spec = WEAPON_SPECS[fighter.weaponId];
  return spec.baseSpinSpeed + Math.min(22, fighter.scaling.spinBonus);
}

export function getEffectiveReach(fighter: Pick<FighterState, 'weaponId' | 'scaling'>): number {
  const spec = WEAPON_SPECS[fighter.weaponId];
  return spec.baseReach + Math.min(120, fighter.scaling.reachBonus);
}

export function getEffectiveArcWidth(fighter: Pick<FighterState, 'weaponId' | 'scaling'>): number {
  const spec = WEAPON_SPECS[fighter.weaponId];
  return Math.min(Math.PI * 1.45, spec.baseArcWidth + fighter.scaling.arcWidthBonus);
}

export function getEffectiveVolleyCount(fighter: Pick<FighterState, 'scaling'>): number {
  return Math.min(8, 1 + fighter.scaling.volleyBonus);
}

export function getEffectiveBlastRadius(fighter: Pick<FighterState, 'weaponId' | 'scaling'>): number {
  const spec = WEAPON_SPECS[fighter.weaponId];
  return Math.min(170, spec.baseBlastRadius + fighter.scaling.blastRadiusBonus);
}

export function getEffectiveMaxSpeed(
  fighter: Pick<FighterState, 'weaponId' | 'scaling'>,
  baseMaxSpeed: number
): number {
  if (fighter.weaponId !== 'unarmed') {
    return baseMaxSpeed;
  }
  return baseMaxSpeed + fighter.scaling.maxSpeedBonus;
}

export function getUnarmedContactDamage(
  fighter: Pick<FighterState, 'vx' | 'vy' | 'scaling'>,
  baseMaxSpeed: number
): number {
  const speed = Math.hypot(fighter.vx, fighter.vy);
  const ratio = Math.max(0, speed - 260) / Math.max(1, baseMaxSpeed - 260);
  const raw = 2 + Math.floor(ratio * (4 + fighter.scaling.damageCapBonus));
  return Math.max(2, Math.round(raw));
}

export function applyWeaponScaling(
  fighter: FighterState,
  trigger: 'hit' | 'body_touch'
): void {
  switch (fighter.weaponId) {
    case 'sword':
      if (trigger === 'hit') {
        fighter.scaling.damageBonus += 1;
        fighter.scaling.scaleCount += 1;
      }
      break;
    case 'dagger':
      if (trigger === 'hit') {
        fighter.scaling.spinBonus = Math.min(22, fighter.scaling.spinBonus + 1.8);
        fighter.scaling.scaleCount += 1;
      }
      break;
    case 'spear':
      if (trigger === 'hit') {
        fighter.scaling.damageBonus += 0.5;
        fighter.scaling.reachBonus = Math.min(120, fighter.scaling.reachBonus + 8);
        fighter.scaling.scaleCount += 1;
      }
      break;
    case 'shield':
      if (trigger === 'body_touch') {
        fighter.scaling.arcWidthBonus = Math.min(
          Math.PI * 1.45 - WEAPON_SPECS.shield.baseArcWidth,
          fighter.scaling.arcWidthBonus + 0.12
        );
        fighter.scaling.scaleCount += 1;
      }
      break;
    case 'scythe':
      if (trigger === 'hit') {
        fighter.scaling.poisonStackBonus += 1;
        fighter.scaling.scaleCount += 1;
      }
      break;
    case 'bow':
      if (trigger === 'hit') {
        fighter.scaling.volleyBonus = Math.min(7, fighter.scaling.volleyBonus + 1);
        fighter.scaling.scaleCount += 1;
      }
      break;
    case 'staff':
      if (trigger === 'hit') {
        fighter.scaling.damageBonus += 0.5;
        fighter.scaling.blastRadiusBonus = Math.min(102, fighter.scaling.blastRadiusBonus + 10);
        fighter.scaling.scaleCount += 1;
      }
      break;
    case 'unarmed':
      if (trigger === 'hit') {
        fighter.scaling.maxSpeedBonus += 45;
        fighter.scaling.damageCapBonus += 0.5;
        fighter.scaling.scaleCount += 1;
      }
      break;
  }
}
