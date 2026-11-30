import type { SeededRng } from '@games/core';
import { isAngleInGap, stepRings } from './rings';
import type { BallEntity, RingEntity, RingRulesConfig, SimEvent } from './types';

export interface SubstepOutcome {
  events: SimEvent[];
  crossedRingIds: number[];
}

export function computeGapChord(
  ring: Pick<RingEntity, 'radius' | 'gapWidthRad' | 'thickness'>
): number {
  return Math.max(
    12,
    2 * ring.radius * Math.sin(Math.min(Math.PI, ring.gapWidthRad) * 0.5) - ring.thickness
  );
}

export function clampBallSpeed(ball: BallEntity, maxSpeed: number): void {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > maxSpeed && speed > 1e-6) {
    const scale = maxSpeed / speed;
    ball.vx *= scale;
    ball.vy *= scale;
  }
}

function enforceMinBounceSpeed(
  ball: BallEntity,
  nx: number,
  ny: number,
  rules: RingRulesConfig,
  rng: SeededRng
): void {
  let speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 1e-6) {
    const kick = rules.gravity > 10 ? 240 : 360;
    ball.vx = nx * kick;
    ball.vy = ny * kick;
    speed = kick;
  }

  const minFloor = rules.gravity > 10 ? 240 : 360;
  if (speed < minFloor) {
    const scale = minFloor / speed;
    ball.vx *= scale;
    ball.vy *= scale;
    speed = minFloor;
  }

  // Break purely radial dead loops with a tiny deterministic tangential nudge
  const cross = Math.abs(ball.vx * ny - ball.vy * nx);
  if (cross < 0.08 * speed) {
    const sign = rng.next() < 0.5 ? -1 : 1;
    const nudge = sign * speed * 0.11;
    ball.vx += -ny * nudge;
    ball.vy += nx * nudge;
  }

  clampBallSpeed(ball, rules.maxBallSpeed);
}

function collectGapCaps(ring: RingEntity): Array<{ angle: number }> {
  const half = ring.gapWidthRad * 0.5;
  const caps = [{ angle: ring.gapAngle - half }, { angle: ring.gapAngle + half }];
  if (ring.oppositeGap) {
    caps.push(
      { angle: ring.gapAngle + Math.PI - half },
      { angle: ring.gapAngle + Math.PI + half }
    );
  }
  return caps;
}

export function stepBallSingleSubstep(
  ball: BallEntity,
  rings: RingEntity[],
  subDt: number,
  centerX: number,
  centerY: number,
  rules: RingRulesConfig,
  rng: SeededRng
): SubstepOutcome {
  const events: SimEvent[] = [];
  const crossedRingIds: number[] = [];

  if (!ball.active) {
    return { events, crossedRingIds };
  }

  const prevDist = Math.hypot(ball.x - centerX, ball.y - centerY);

  ball.vy += rules.gravity * subDt;
  clampBallSpeed(ball, rules.maxBallSpeed);
  ball.x += ball.vx * subDt;
  ball.y += ball.vy * subDt;
  ball.hitFlash = Math.max(0, ball.hitFlash - subDt * 7);

  for (const ring of rings) {
    if (ring.broken) {
      continue;
    }

    const h = ring.thickness * 0.5;
    const innerEdge = ring.radius - h;
    const outerEdge = ring.radius + h;

    let dx = ball.x - centerX;
    let dy = ball.y - centerY;
    let dist = Math.hypot(dx, dy);

    const minSweep = Math.min(prevDist, dist) - ball.radius;
    const maxSweep = Math.max(prevDist, dist) + ball.radius;
    if (maxSweep < innerEdge - 2 || minSweep > outerEdge + 2) {
      continue;
    }

    // 1. Check rounded gap-lip Circle-Circle endpoint collision first
    let hitLip = false;
    const caps = collectGapCaps(ring);
    for (const cap of caps) {
      const capX = centerX + ring.radius * Math.cos(cap.angle);
      const capY = centerY + ring.radius * Math.sin(cap.angle);
      const cdx = ball.x - capX;
      const cdy = ball.y - capY;
      const capDist = Math.hypot(cdx, cdy);
      const minSep = ball.radius + h;

      if (capDist < minSep) {
        let nx: number;
        let ny: number;
        if (capDist > 1e-6) {
          nx = cdx / capDist;
          ny = cdy / capDist;
        } else {
          const rSafe = Math.max(1e-6, dist);
          const sign = prevDist <= ring.radius ? -1 : 1;
          nx = (dx / rSafe) * sign;
          ny = (dy / rSafe) * sign;
        }

        ball.x = capX + nx * (minSep + 0.05);
        ball.y = capY + ny * (minSep + 0.05);

        const capVx = -ring.angularVel * (capY - centerY);
        const capVy = ring.angularVel * (capX - centerX);
        const relVx = ball.vx - capVx;
        const relVy = ball.vy - capVy;
        const vn = relVx * nx + relVy * ny;

        if (vn < 0) {
          ball.vx -= (1 + rules.restitution) * vn * nx;
          ball.vy -= (1 + rules.restitution) * vn * ny;

          const tx = -ny;
          const ty = nx;
          const spinKick = (capVx * tx + capVy * ty) * 0.12;
          ball.vx += tx * spinKick;
          ball.vy += ty * spinKick;

          enforceMinBounceSpeed(ball, nx, ny, rules, rng);

          ring.hitFlash = 1;
          ball.hitFlash = 1;
          ball.bounces += 1;

          const intensity = Math.min(1.4, Math.max(0.25, Math.abs(vn) / 650));
          events.push({
            type: 'lip_bounce',
            ballId: ball.id,
            racerId: ball.racerId,
            ringId: ring.id,
            ringIndex: ring.index,
            x: capX + nx * h,
            y: capY + ny * h,
            intensity,
            color: ball.color
          });
        }

        hitLip = true;
        break;
      }
    }

    // 2. Re-evaluate after possible position changes
    dx = ball.x - centerX;
    dy = ball.y - centerY;
    dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const inGap = isAngleInGap(angle, ring);

    if (inGap) {
      // 3. Atomic outward escape detection across outerEdge
      if (
        (prevDist < outerEdge && dist >= outerEdge) ||
        (prevDist < ring.radius && dist > outerEdge + ball.radius * 0.2)
      ) {
        crossedRingIds.push(ring.id);
      }
      continue;
    }

    if (hitLip) {
      continue;
    }

    // 4. Solid thick-arc wall reflection using prevDist side-memory
    const ux = dist > 1e-6 ? dx / dist : 1;
    const uy = dist > 1e-6 ? dy / dist : 0;
    const approachingFromInside = prevDist <= ring.radius;

    if (approachingFromInside && dist + ball.radius > innerEdge) {
      const targetDist = Math.max(0, innerEdge - ball.radius - 0.05);
      ball.x = centerX + ux * targetDist;
      ball.y = centerY + uy * targetDist;

      const nx = -ux;
      const ny = -uy;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= (1 + rules.restitution) * vn * nx;
        ball.vy -= (1 + rules.restitution) * vn * ny;

        const tx = -uy;
        const ty = ux;
        const spinKick = ring.angularVel * ring.radius * 0.16;
        ball.vx += tx * spinKick;
        ball.vy += ty * spinKick;

        enforceMinBounceSpeed(ball, nx, ny, rules, rng);

        ring.hitFlash = 1;
        ball.hitFlash = 1;
        ball.bounces += 1;

        const intensity = Math.min(1.4, Math.max(0.25, Math.abs(vn) / 650));
        events.push({
          type: 'ring_bounce',
          ballId: ball.id,
          racerId: ball.racerId,
          ringId: ring.id,
          ringIndex: ring.index,
          x: centerX + ux * innerEdge,
          y: centerY + uy * innerEdge,
          intensity,
          color: ball.color
        });
      }
    } else if (!approachingFromInside && dist - ball.radius < outerEdge) {
      const targetDist = outerEdge + ball.radius + 0.05;
      ball.x = centerX + ux * targetDist;
      ball.y = centerY + uy * targetDist;

      const nx = ux;
      const ny = uy;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= (1 + rules.restitution) * vn * nx;
        ball.vy -= (1 + rules.restitution) * vn * ny;

        const tx = -uy;
        const ty = ux;
        const spinKick = ring.angularVel * ring.radius * 0.16;
        ball.vx += tx * spinKick;
        ball.vy += ty * spinKick;

        enforceMinBounceSpeed(ball, nx, ny, rules, rng);

        ring.hitFlash = 1;
        ball.hitFlash = 1;
        ball.bounces += 1;

        const intensity = Math.min(1.4, Math.max(0.25, Math.abs(vn) / 650));
        events.push({
          type: 'ring_bounce',
          ballId: ball.id,
          racerId: ball.racerId,
          ringId: ring.id,
          ringIndex: ring.index,
          x: centerX + ux * outerEdge,
          y: centerY + uy * outerEdge,
          intensity,
          color: ball.color
        });
      }
    }
  }

  return { events, crossedRingIds };
}

export function stepBallSubstepped(
  ball: BallEntity,
  rings: RingEntity[],
  dt: number,
  centerX: number,
  centerY: number,
  rules: RingRulesConfig,
  rng: SeededRng,
  advanceRings = true
): SubstepOutcome {
  const maxDisp = Math.max(3, Math.min(ball.radius * 0.4, rules.ringThickness * 0.45));
  const estSpeed = Math.hypot(ball.vx, ball.vy) + rules.gravity * dt;
  const substeps = Math.max(1, Math.min(32, Math.ceil((estSpeed * dt) / maxDisp)));
  const subDt = dt / substeps;

  const events: SimEvent[] = [];
  const crossedRingIds: number[] = [];

  for (let s = 0; s < substeps; s += 1) {
    if (advanceRings) {
      stepRings(rings, subDt, rules);
    }
    const res = stepBallSingleSubstep(ball, rings, subDt, centerX, centerY, rules, rng);
    events.push(...res.events);
    for (const id of res.crossedRingIds) {
      if (!crossedRingIds.includes(id)) {
        crossedRingIds.push(id);
      }
    }
  }

  return { events, crossedRingIds };
}

export function resolveBallToBallCollisions(
  balls: BallEntity[],
  restitution: number,
  maxBallSpeed: number
): SimEvent[] {
  const events: SimEvent[] = [];
  const e = Math.min(1.05, Math.max(0.85, restitution));

  for (let i = 0; i < balls.length; i += 1) {
    const a = balls[i]!;
    if (!a.active) {
      continue;
    }

    for (let j = i + 1; j < balls.length; j += 1) {
      const b = balls[j]!;
      if (!b.active) {
        continue;
      }

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;

      if (distSq >= minDist * minDist) {
        continue;
      }

      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-6 ? dx / dist : 1;
      const ny = dist > 1e-6 ? dy / dist : 0;
      const overlap = minDist - dist;

      const massA = a.radius * a.radius;
      const massB = b.radius * b.radius;
      const invMassA = 1 / massA;
      const invMassB = 1 / massB;
      const invMassSum = invMassA + invMassB;

      a.x -= nx * overlap * (invMassA / invMassSum);
      a.y -= ny * overlap * (invMassA / invMassSum);
      b.x += nx * overlap * (invMassB / invMassSum);
      b.y += ny * overlap * (invMassB / invMassSum);

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;

      if (velAlongNormal < 0) {
        const jImpulse = (-(1 + e) * velAlongNormal) / invMassSum;
        a.vx -= jImpulse * invMassA * nx;
        a.vy -= jImpulse * invMassA * ny;
        b.vx += jImpulse * invMassB * nx;
        b.vy += jImpulse * invMassB * ny;

        clampBallSpeed(a, maxBallSpeed);
        clampBallSpeed(b, maxBallSpeed);

        const intensity = Math.min(1.2, Math.max(0.2, Math.abs(velAlongNormal) / 600));
        events.push({
          type: 'ball_collide',
          ballAId: a.id,
          ballBId: b.id,
          x: a.x + nx * a.radius,
          y: a.y + ny * a.radius,
          intensity
        });
      }
    }
  }

  return events;
}
