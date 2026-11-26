import type { SeededRng } from '@games/core';
import type { ArenaBounds, ArenaConfig, FighterState } from './types';
import { getEffectiveArcWidth, getEffectiveMaxSpeed, getEffectiveReach, WEAPON_SPECS } from './weapons';

export const LOGICAL_WIDTH = 1080;
export const LOGICAL_HEIGHT = 1920;
export const ARENA_CENTER_X = 540;
export const ARENA_CENTER_Y = 840;
export const BASE_BALL_RADIUS = 44;
export const GRAVITY = 620;
export const MIN_SPEED = 320;
export const BASE_MAX_SPEED = 640;
export const UNARMED_WALL_ACCEL = 38;
export const SHIELD_ORBIT_GAP = 18;

export function createArenaBounds(config: ArenaConfig): ArenaBounds {
  const half = config.initialSize * 0.5;
  return {
    left: ARENA_CENTER_X - half,
    right: ARENA_CENTER_X + half,
    top: ARENA_CENTER_Y - half,
    bottom: ARENA_CENTER_Y + half,
    centerX: ARENA_CENTER_X,
    centerY: ARENA_CENTER_Y,
    size: config.initialSize,
    initialSize: config.initialSize,
    minSize: config.minSize,
    gravityEnabled: config.gravityEnabled,
    shrinkArena: config.shrinkArena,
    shrinkRate: config.shrinkRate
  };
}

export function shrinkArenaBounds(arena: ArenaBounds, deltaSize: number): void {
  if (deltaSize <= 0 || arena.size <= arena.minSize) {
    return;
  }
  const nextSize = Math.max(arena.minSize, arena.size - deltaSize);
  const half = nextSize * 0.5;
  arena.size = nextSize;
  arena.left = arena.centerX - half;
  arena.right = arena.centerX + half;
  arena.top = arena.centerY - half;
  arena.bottom = arena.centerY + half;
}

export function normalizeAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  let angle = rad % twoPi;
  if (angle < 0) {
    angle += twoPi;
  }
  return angle;
}

export function angleDiff(a: number, b: number): number {
  let diff = normalizeAngle(a - b);
  if (diff > Math.PI) {
    diff -= Math.PI * 2;
  }
  return diff;
}

export function pointToSegmentDistanceSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { distSq: number; closestX: number; closestY: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-9) {
    const dx = px - ax;
    const dy = py - ay;
    return { distSq: dx * dx + dy * dy, closestX: ax, closestY: ay, t: 0 };
  }
  const rawT = ((px - ax) * abx + (py - ay) * aby) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const closestX = ax + t * abx;
  const closestY = ay + t * aby;
  const dx = px - closestX;
  const dy = py - closestY;
  return { distSq: dx * dx + dy * dy, closestX, closestY, t };
}

export function segmentsIntersectOrClose(
  a1x: number,
  a1y: number,
  a2x: number,
  a2y: number,
  b1x: number,
  b1y: number,
  b2x: number,
  b2y: number,
  minDist: number
): { hit: boolean; x: number; y: number } {
  const cross = (ux: number, uy: number, vx: number, vy: number): number => ux * vy - uy * vx;

  const dax = a2x - a1x;
  const day = a2y - a1y;
  const dbx = b2x - b1x;
  const dby = b2y - b1y;
  const denom = cross(dax, day, dbx, dby);

  if (Math.abs(denom) > 1e-6) {
    const qpx = b1x - a1x;
    const qpy = b1y - a1y;
    const t = cross(qpx, qpy, dbx, dby) / denom;
    const u = cross(qpx, qpy, dax, day) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return { hit: true, x: a1x + t * dax, y: a1y + t * day };
    }
  }

  const minSq = minDist * minDist;
  const candidates = [
    pointToSegmentDistanceSq(a1x, a1y, b1x, b1y, b2x, b2y),
    pointToSegmentDistanceSq(a2x, a2y, b1x, b1y, b2x, b2y),
    pointToSegmentDistanceSq(b1x, b1y, a1x, a1y, a2x, a2y),
    pointToSegmentDistanceSq(b2x, b2y, a1x, a1y, a2x, a2y)
  ];

  let best = candidates[0]!;
  for (let i = 1; i < candidates.length; i += 1) {
    const c = candidates[i]!;
    if (c.distSq < best.distSq) {
      best = c;
    }
  }

  if (best.distSq <= minSq) {
    return { hit: true, x: best.closestX, y: best.closestY };
  }

  return { hit: false, x: 0, y: 0 };
}

export function getMeleeSegment(
  fighter: FighterState,
  angleOverride?: number
): { ax: number; ay: number; bx: number; by: number; width: number } {
  const angle = angleOverride ?? fighter.weaponAngle;
  const reach = getEffectiveReach(fighter);
  const spec = WEAPON_SPECS[fighter.weaponId];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const startR = fighter.radius * 0.72;
  const endR = fighter.radius + reach;
  return {
    ax: fighter.x + cos * startR,
    ay: fighter.y + sin * startR,
    bx: fighter.x + cos * endR,
    by: fighter.y + sin * endR,
    width: spec.bladeWidth
  };
}

export function doesSegmentHitCircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  radius: number
): { hit: boolean; x: number; y: number } {
  const res = pointToSegmentDistanceSq(cx, cy, ax, ay, bx, by);
  if (res.distSq <= radius * radius) {
    return { hit: true, x: res.closestX, y: res.closestY };
  }
  return { hit: false, x: 0, y: 0 };
}

export function getShieldOrbitRadius(shieldFighter: Pick<FighterState, 'radius'>): number {
  return shieldFighter.radius + SHIELD_ORBIT_GAP;
}

export function isPointOnShieldArc(
  shieldFighter: FighterState,
  px: number,
  py: number,
  radialMargin: number
): boolean {
  const dx = px - shieldFighter.x;
  const dy = py - shieldFighter.y;
  const dist = Math.hypot(dx, dy);
  const orbitR = getShieldOrbitRadius(shieldFighter);
  if (Math.abs(dist - orbitR) > radialMargin) {
    return false;
  }
  const halfArc = getEffectiveArcWidth(shieldFighter) * 0.5;
  const ptAngle = Math.atan2(dy, dx);
  return Math.abs(angleDiff(ptAngle, shieldFighter.weaponAngle)) <= halfArc;
}

export function doesSegmentHitShieldArc(
  shieldFighter: FighterState,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radialMargin: number
): { hit: boolean; x: number; y: number } {
  const closest = pointToSegmentDistanceSq(shieldFighter.x, shieldFighter.y, ax, ay, bx, by);
  const samples = [0, 0.25, 0.5, 0.75, 1, closest.t];
  for (const t of samples) {
    const sx = ax + (bx - ax) * t;
    const sy = ay + (by - ay) * t;
    if (isPointOnShieldArc(shieldFighter, sx, sy, radialMargin)) {
      return { hit: true, x: sx, y: sy };
    }
  }
  return { hit: false, x: 0, y: 0 };
}

export function clampFighterVelocity(fighter: FighterState): void {
  const maxSpeed = getEffectiveMaxSpeed(fighter, BASE_MAX_SPEED);
  let speed = Math.hypot(fighter.vx, fighter.vy);
  if (speed < 1e-4) {
    fighter.vx = MIN_SPEED * 0.707;
    fighter.vy = MIN_SPEED * 0.707;
    return;
  }
  if (speed < MIN_SPEED) {
    const scale = MIN_SPEED / speed;
    fighter.vx *= scale;
    fighter.vy *= scale;
    speed = MIN_SPEED;
  }
  if (speed > maxSpeed) {
    const scale = maxSpeed / speed;
    fighter.vx *= scale;
    fighter.vy *= scale;
  }
}

export function stepBallMotion(
  fighter: FighterState,
  arena: ArenaBounds,
  dt: number,
  rng: SeededRng
): { bounced: boolean; x: number; y: number; intensity: number } {
  if (arena.gravityEnabled) {
    fighter.vy += GRAVITY * dt;
  }

  fighter.x += fighter.vx * dt;
  fighter.y += fighter.vy * dt;

  let bounced = false;
  let impactSpeed = 0;
  let bounceX = fighter.x;
  let bounceY = fighter.y;

  const minX = arena.left + fighter.radius;
  const maxX = arena.right - fighter.radius;
  const minY = arena.top + fighter.radius;
  const maxY = arena.bottom - fighter.radius;

  if (fighter.x <= minX) {
    fighter.x = minX;
    impactSpeed = Math.max(impactSpeed, Math.abs(fighter.vx));
    fighter.vx = Math.abs(fighter.vx);
    bounceX = arena.left;
    bounceY = fighter.y;
    bounced = true;
  } else if (fighter.x >= maxX) {
    fighter.x = maxX;
    impactSpeed = Math.max(impactSpeed, Math.abs(fighter.vx));
    fighter.vx = -Math.abs(fighter.vx);
    bounceX = arena.right;
    bounceY = fighter.y;
    bounced = true;
  }

  if (fighter.y <= minY) {
    fighter.y = minY;
    impactSpeed = Math.max(impactSpeed, Math.abs(fighter.vy));
    fighter.vy = Math.abs(fighter.vy);
    bounceX = fighter.x;
    bounceY = arena.top;
    bounced = true;
  } else if (fighter.y >= maxY) {
    fighter.y = maxY;
    impactSpeed = Math.max(impactSpeed, Math.abs(fighter.vy));
    fighter.vy = -Math.abs(fighter.vy);
    bounceX = fighter.x;
    bounceY = arena.bottom;
    bounced = true;
  }

  if (bounced) {
    // Deterministic anti-axis-lock nudge prevents infinite vertical/horizontal loops.
    if (Math.abs(fighter.vx) < 70) {
      fighter.vx += (fighter.vx >= 0 ? 1 : -1) * rng.range(45, 95);
    }
    if (Math.abs(fighter.vy) < 70) {
      fighter.vy += (fighter.vy >= 0 ? 1 : -1) * rng.range(45, 95);
    }

    if (fighter.weaponId === 'unarmed') {
      const currentSpeed = Math.hypot(fighter.vx, fighter.vy);
      if (currentSpeed > 1) {
        const nextSpeed = currentSpeed + UNARMED_WALL_ACCEL;
        const ratio = nextSpeed / currentSpeed;
        fighter.vx *= ratio;
        fighter.vy *= ratio;
      }
    }
  }

  clampFighterVelocity(fighter);

  return {
    bounced,
    x: bounceX,
    y: bounceY,
    intensity: Math.min(1.4, Math.max(0.25, impactSpeed / 520))
  };
}

export function resolveBallPairCollision(
  a: FighterState,
  b: FighterState
): { collided: boolean; nx: number; ny: number; contactX: number; contactY: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const minDist = a.radius + b.radius;

  if (distSq >= minDist * minDist) {
    return { collided: false, nx: 0, ny: 0, contactX: 0, contactY: 0 };
  }

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-5 ? dx / dist : 1;
  const ny = dist > 1e-5 ? dy / dist : 0;
  const overlap = minDist - dist;

  const invMassA = 1 / a.mass;
  const invMassB = 1 / b.mass;
  const invMassSum = invMassA + invMassB;

  a.x -= nx * overlap * (invMassA / invMassSum);
  a.y -= ny * overlap * (invMassA / invMassSum);
  b.x += nx * overlap * (invMassB / invMassSum);
  b.y += ny * overlap * (invMassB / invMassSum);

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const velAlongNormal = rvx * nx + rvy * ny;

  if (velAlongNormal < 0) {
    const restitution = 1.02;
    const j = (-(1 + restitution) * velAlongNormal) / invMassSum;
    a.vx -= j * invMassA * nx;
    a.vy -= j * invMassA * ny;
    b.vx += j * invMassB * nx;
    b.vy += j * invMassB * ny;
    clampFighterVelocity(a);
    clampFighterVelocity(b);
  }

  return {
    collided: true,
    nx,
    ny,
    contactX: a.x + nx * a.radius,
    contactY: a.y + ny * a.radius
  };
}
