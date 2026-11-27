import type { SeededRng } from '@games/core';
import {
  MAX_OUTER_RADIUS,
  MIN_INNER_RADIUS,
  type RingEntity,
  type RingRulesConfig
} from './types';

export const TAU = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;

export function normalizeAngle(rad: number): number {
  let a = rad % TAU;
  if (a < 0) {
    a += TAU;
  }
  return a;
}

export function shortestAngleDiff(a: number, b: number): number {
  let diff = (a - b) % TAU;
  if (diff > Math.PI) {
    diff -= TAU;
  } else if (diff < -Math.PI) {
    diff += TAU;
  }
  return diff;
}

export function isAngleInGap(
  angleRad: number,
  ring: Pick<RingEntity, 'gapAngle' | 'gapWidthRad' | 'oppositeGap'>
): boolean {
  const half = ring.gapWidthRad * 0.5;
  if (Math.abs(shortestAngleDiff(angleRad, ring.gapAngle)) <= half) {
    return true;
  }
  if (ring.oppositeGap && Math.abs(shortestAngleDiff(angleRad, ring.gapAngle + Math.PI)) <= half) {
    return true;
  }
  return false;
}

export function buildRings(rules: RingRulesConfig, rng: SeededRng): RingEntity[] {
  const count = Math.max(1, Math.round(rules.ringCount));
  const thickness = rules.ringThickness;
  const gapWidthRad = rules.gapAngleDeg * DEG_TO_RAD;
  const baseAngularVel = rules.rotationSpeedDeg * DEG_TO_RAD;
  const outerR = MAX_OUTER_RADIUS - thickness * 0.5;

  let radii: number[];
  if (count === 1) {
    radii = [330];
  } else if (count === 2) {
    radii = [235, 395];
  } else {
    const innerR = Math.max(MIN_INNER_RADIUS, Math.min(170, 115 + (16 - count) * 4));
    const step = (outerR - innerR) / (count - 1);
    radii = Array.from({ length: count }, (_, idx) => innerR + idx * step);
  }

  const basePhase = rng.range(0, TAU);
  const rings: RingEntity[] = [];

  for (let i = 0; i < count; i += 1) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    let angularVel = baseAngularVel;
    if (rules.rotationPattern === 'alternating') {
      const sign = i % 2 === 0 ? 1 : -1;
      angularVel = sign * baseAngularVel * (0.85 + t * 0.35);
    } else if (rules.rotationPattern === 'same') {
      angularVel = baseAngularVel * (0.85 + t * 0.35);
    } else {
      const sign = i % 2 === 0 ? 1 : -1;
      angularVel = sign * baseAngularVel * (0.7 + t * 0.95);
    }

    const gapAngle = normalizeAngle(basePhase + i * 1.17 + rng.range(-0.35, 0.35));

    rings.push({
      id: i + 1,
      index: i,
      radius: radii[i]!,
      thickness,
      gapAngle,
      gapWidthRad,
      oppositeGap: rules.oppositeGap,
      angularVel,
      broken: false,
      hitFlash: 0
    });
  }

  return rings;
}

export function stepRings(
  rings: RingEntity[],
  dt: number,
  rules: RingRulesConfig,
  minAllowedInnerRadius = MIN_INNER_RADIUS
): void {
  const minFloor = Math.max(MIN_INNER_RADIUS, minAllowedInnerRadius);
  let prevUnbrokenRadius: number | null = null;

  for (const ring of rings) {
    if (ring.broken) {
      continue;
    }

    ring.gapAngle = normalizeAngle(ring.gapAngle + ring.angularVel * dt);
    ring.hitFlash = Math.max(0, ring.hitFlash - dt * 6);

    if (rules.shrinkRings && rules.shrinkRatePxPerSec > 0) {
      const nextRadius = ring.radius - rules.shrinkRatePxPerSec * dt;
      const minSpacingRadius =
        prevUnbrokenRadius === null ? minFloor : prevUnbrokenRadius + ring.thickness + 18;
      ring.radius = Math.max(minFloor, minSpacingRadius, nextRadius);
    }

    prevUnbrokenRadius = ring.radius;
  }
}
