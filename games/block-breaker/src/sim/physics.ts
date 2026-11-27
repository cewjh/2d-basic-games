import type { SeededRng } from '@games/core';
import type { BallEntity, BlockEntity, LaneBounds } from './types';

export interface WallBounceHit {
  x: number;
  y: number;
  intensity: number;
}

export interface BlockContactHit {
  block: BlockEntity;
  hitX: number;
  hitY: number;
  nx: number;
  ny: number;
}

export interface SubstepResult {
  wallBounces: WallBounceHit[];
  blockHits: BlockContactHit[];
}

export interface RaycastHit {
  block: BlockEntity;
  hitX: number;
  hitY: number;
  dist: number;
}

const MIN_VERTICAL_BOUNCE = 110;
const MIN_HORIZONTAL_BOUNCE = 65;
const MIN_BALL_SPEED = 240;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampSpeed(ball: BallEntity, maxSpeed: number): void {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > maxSpeed && speed > 0) {
    const scale = maxSpeed / speed;
    ball.vx *= scale;
    ball.vy *= scale;
  } else if (speed > 0 && speed < MIN_BALL_SPEED) {
    const scale = MIN_BALL_SPEED / speed;
    ball.vx *= scale;
    ball.vy *= scale;
  } else if (speed === 0) {
    ball.vx = 90;
    ball.vy = MIN_BALL_SPEED;
  }
}

function preventBounceLock(ball: BallEntity, rng: SeededRng): void {
  if (Math.abs(ball.vy) < MIN_VERTICAL_BOUNCE) {
    const signY = ball.vy >= 0 ? 1 : -1;
    ball.vy = signY * (MIN_VERTICAL_BOUNCE + rng.range(24, 64));
  }
  if (Math.abs(ball.vx) < MIN_HORIZONTAL_BOUNCE) {
    const signX = ball.vx === 0 ? (rng.next() < 0.5 ? -1 : 1) : ball.vx > 0 ? 1 : -1;
    ball.vx = signX * (MIN_HORIZONTAL_BOUNCE + rng.range(22, 56));
  }
}

function collideCircleAabb(
  cx: number,
  cy: number,
  r: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): { nx: number; ny: number; depth: number; hitX: number; hitY: number } | null {
  const closestX = clamp(cx, bx, bx + bw);
  const closestY = clamp(cy, by, by + bh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= r * r) {
    return null;
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    return {
      nx: dx / dist,
      ny: dy / dist,
      depth: r - dist,
      hitX: closestX,
      hitY: closestY
    };
  }

  // Ball center inside box: resolve along axis of least penetration
  const leftPen = cx - bx;
  const rightPen = bx + bw - cx;
  const topPen = cy - by;
  const bottomPen = by + bh - cy;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

  if (minPen === topPen) {
    return { nx: 0, ny: -1, depth: r + topPen, hitX: cx, hitY: by };
  }
  if (minPen === bottomPen) {
    return { nx: 0, ny: 1, depth: r + bottomPen, hitX: cx, hitY: by + bh };
  }
  if (minPen === leftPen) {
    return { nx: -1, ny: 0, depth: r + leftPen, hitX: bx, hitY: cy };
  }
  return { nx: 1, ny: 0, depth: r + rightPen, hitX: bx + bw, hitY: cy };
}

function collideCircleRamp(
  cx: number,
  cy: number,
  r: number,
  block: BlockEntity
): { nx: number; ny: number; depth: number; hitX: number; hitY: number } | null {
  const { x, y, width, height } = block;
  const orientation = block.orientation ?? 'left';

  // Triangle vertices:
  // orientation 'left': (x, y), (x, y + height), (x + width, y + height) -> slope from top-left to bottom-right
  // orientation 'right': (x + width, y), (x, y + height), (x + width, y + height) -> slope from bottom-left to top-right
  const ax = orientation === 'left' ? x : x;
  const ay = orientation === 'left' ? y : y + height;
  const bx = orientation === 'left' ? x + width : x + width;
  const by = orientation === 'left' ? y + height : y;

  const sx = bx - ax;
  const sy = by - ay;
  const lenSq = sx * sx + sy * sy;
  if (lenSq <= 0) {
    return null;
  }

  // Outward diagonal normal pointing above/outside the slope
  const slopeLen = Math.sqrt(lenSq);
  const slopeNx = orientation === 'left' ? height / slopeLen : -height / slopeLen;
  const slopeNy = -width / slopeLen;

  const t = clamp(((cx - ax) * sx + (cy - ay) * sy) / lenSq, 0, 1);
  const px = ax + sx * t;
  const py = ay + sy * t;
  const dx = cx - px;
  const dy = cy - py;
  const distSq = dx * dx + dy * dy;

  // Check if center is on the outward side of the diagonal or intersecting it
  const signedDist = (cx - ax) * slopeNx + (cy - ay) * slopeNy;

  if (signedDist >= -r * 0.35 && distSq < r * r) {
    const dist = Math.sqrt(distSq);
    if (dist > 1e-6) {
      // Ensure normal pushes toward outward side when center crossed slightly inside
      const dot = dx * slopeNx + dy * slopeNy;
      const nx = dot >= 0 ? dx / dist : slopeNx;
      const ny = dot >= 0 ? dy / dist : slopeNy;
      const depth = dot >= 0 ? r - dist : r + dist;
      return { nx, ny, depth, hitX: px, hitY: py };
    }
    return { nx: slopeNx, ny: slopeNy, depth: r, hitX: px, hitY: py };
  }

  // Fallback to AABB only if ball hits the bottom or solid vertical back edge
  if (signedDist < 0) {
    return collideCircleAabb(cx, cy, r, x, y, width, height);
  }

  return null;
}

export function stepBallSubstepped(
  ball: BallEntity,
  laneBounds: Pick<LaneBounds, 'worldWidth' | 'worldHeight'>,
  blocks: readonly BlockEntity[],
  dt: number,
  gravity: number,
  maxSpeed: number,
  rng: SeededRng
): SubstepResult {
  const wallBounces: WallBounceHit[] = [];
  const blockHits: BlockContactHit[] = [];

  const approxSpeed = Math.hypot(ball.vx, ball.vy) + Math.abs(gravity) * dt;
  const maxStep = Math.max(4, ball.radius * 0.45);
  const substeps = Math.max(1, Math.min(96, Math.ceil((approxSpeed * dt) / maxStep)));
  const subDt = dt / substeps;

  for (let step = 0; step < substeps; step += 1) {
    ball.vy += gravity * subDt;
    clampSpeed(ball, maxSpeed);

    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;

    // Resolve lane walls
    let bouncedWall = false;
    if (ball.x - ball.radius < 0) {
      ball.x = ball.radius;
      if (ball.vx < 0) {
        ball.vx = Math.abs(ball.vx) * 0.99;
      }
      wallBounces.push({
        x: 0,
        y: ball.y,
        intensity: clamp(Math.abs(ball.vx) / 900, 0.25, 1.2)
      });
      bouncedWall = true;
    } else if (ball.x + ball.radius > laneBounds.worldWidth) {
      ball.x = laneBounds.worldWidth - ball.radius;
      if (ball.vx > 0) {
        ball.vx = -Math.abs(ball.vx) * 0.99;
      }
      wallBounces.push({
        x: laneBounds.worldWidth,
        y: ball.y,
        intensity: clamp(Math.abs(ball.vx) / 900, 0.25, 1.2)
      });
      bouncedWall = true;
    }

    if (ball.y - ball.radius < 0) {
      ball.y = ball.radius;
      if (ball.vy < 0) {
        ball.vy = Math.abs(ball.vy) * 0.985;
      }
      wallBounces.push({
        x: ball.x,
        y: 0,
        intensity: clamp(Math.abs(ball.vy) / 900, 0.25, 1.2)
      });
      bouncedWall = true;
    } else if (ball.y + ball.radius > laneBounds.worldHeight) {
      ball.y = laneBounds.worldHeight - ball.radius;
      if (ball.vy > 0) {
        ball.vy = -Math.abs(ball.vy) * 0.985;
      }
      wallBounces.push({
        x: ball.x,
        y: laneBounds.worldHeight,
        intensity: clamp(Math.abs(ball.vy) / 900, 0.25, 1.2)
      });
      bouncedWall = true;
    }

    if (bouncedWall) {
      preventBounceLock(ball, rng);
      clampSpeed(ball, maxSpeed);
    }

    // Resolve block collisions (deepest penetration first)
    const minX = ball.x - ball.radius - 2;
    const maxX = ball.x + ball.radius + 2;
    const minY = ball.y - ball.radius - 2;
    const maxY = ball.y + ball.radius + 2;

    let bestHit: {
      block: BlockEntity;
      nx: number;
      ny: number;
      depth: number;
      hitX: number;
      hitY: number;
    } | null = null;

    for (const block of blocks) {
      if (!block.alive) {
        continue;
      }
      if (
        block.x > maxX ||
        block.x + block.width < minX ||
        block.y > maxY ||
        block.y + block.height < minY
      ) {
        continue;
      }

      const hit =
        block.kind === 'ramp'
          ? collideCircleRamp(ball.x, ball.y, ball.radius, block)
          : collideCircleAabb(
              ball.x,
              ball.y,
              ball.radius,
              block.x,
              block.y,
              block.width,
              block.height
            );

      if (hit && (!bestHit || hit.depth > bestHit.depth)) {
        bestHit = { block, ...hit };
      }
    }

    if (bestHit) {
      ball.x += bestHit.nx * bestHit.depth;
      ball.y += bestHit.ny * bestHit.depth;

      const vn = ball.vx * bestHit.nx + ball.vy * bestHit.ny;
      if (vn < 0) {
        const restitution = bestHit.block.kind === 'bumper' ? 1.18 : 0.985;
        ball.vx -= (1 + restitution) * vn * bestHit.nx;
        ball.vy -= (1 + restitution) * vn * bestHit.ny;
      } else if (bestHit.block.kind === 'bumper') {
        ball.vx += bestHit.nx * 140;
        ball.vy += bestHit.ny * 140;
      }

      // Re-clamp against lane walls in case block push moved ball across wall
      ball.x = clamp(ball.x, ball.radius, Math.max(ball.radius, laneBounds.worldWidth - ball.radius));
      ball.y = clamp(ball.y, ball.radius, Math.max(ball.radius, laneBounds.worldHeight - ball.radius));

      preventBounceLock(ball, rng);
      clampSpeed(ball, maxSpeed);

      blockHits.push({
        block: bestHit.block,
        hitX: bestHit.hitX,
        hitY: bestHit.hitY,
        nx: bestHit.nx,
        ny: bestHit.ny
      });
    }
  }

  return { wallBounces, blockHits };
}

export function resolveBallToBallCollisions(
  balls: BallEntity[],
  laneBounds: Pick<LaneBounds, 'worldWidth' | 'worldHeight'>,
  maxSpeed: number
): void {
  const count = balls.length;
  for (let i = 0; i < count; i += 1) {
    const a = balls[i];
    if (!a) {
      continue;
    }
    for (let j = i + 1; j < count; j += 1) {
      const b = balls[j];
      if (!b) {
        continue;
      }
      if (a.stickyTimer > 0 && b.stickyTimer > 0) {
        continue;
      }

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;

      if (distSq >= minDist * minDist) {
        continue;
      }

      const dist = distSq > 1e-6 ? Math.sqrt(distSq) : 1;
      const nx = distSq > 1e-6 ? dx / dist : 1;
      const ny = distSq > 1e-6 ? dy / dist : 0;
      const overlap = minDist - dist;

      const aPinned = a.stickyTimer > 0;
      const bPinned = b.stickyTimer > 0;

      if (!aPinned && !bPinned) {
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;
      } else if (aPinned) {
        b.x += nx * overlap;
        b.y += ny * overlap;
      } else {
        a.x -= nx * overlap;
        a.y -= ny * overlap;
      }

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal < 0) {
        const massA = Math.max(1, a.radius * a.radius);
        const massB = Math.max(1, b.radius * b.radius);
        const invMassA = aPinned ? 0 : 1 / massA;
        const invMassB = bPinned ? 0 : 1 / massB;
        const invMassSum = invMassA + invMassB;
        if (invMassSum > 0) {
          const restitution = 0.96;
          const jImpulse = (-(1 + restitution) * velAlongNormal) / invMassSum;
          if (!aPinned) {
            a.vx -= jImpulse * invMassA * nx;
            a.vy -= jImpulse * invMassA * ny;
            clampSpeed(a, maxSpeed);
          }
          if (!bPinned) {
            b.vx += jImpulse * invMassB * nx;
            b.vy += jImpulse * invMassB * ny;
            clampSpeed(b, maxSpeed);
          }
        }
      }

      a.x = clamp(a.x, a.radius, Math.max(a.radius, laneBounds.worldWidth - a.radius));
      a.y = clamp(a.y, a.radius, Math.max(a.radius, laneBounds.worldHeight - a.radius));
      b.x = clamp(b.x, b.radius, Math.max(b.radius, laneBounds.worldWidth - b.radius));
      b.y = clamp(b.y, b.radius, Math.max(b.radius, laneBounds.worldHeight - b.radius));
    }
  }
}

export function raycastBlocks(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist: number,
  blocks: readonly BlockEntity[]
): RaycastHit | null {
  const dirLen = Math.hypot(dx, dy);
  if (dirLen <= 1e-8) {
    return null;
  }
  const ndx = dx / dirLen;
  const ndy = dy / dirLen;

  let closest: RaycastHit | null = null;

  for (const block of blocks) {
    if (!block.alive) {
      continue;
    }

    const minX = block.x;
    const maxX = block.x + block.width;
    const minY = block.y;
    const maxY = block.y + block.height;

    let tmin = 0;
    let tmax = maxDist;

    if (Math.abs(ndx) < 1e-8) {
      if (ox < minX || ox > maxX) {
        continue;
      }
    } else {
      const invX = 1 / ndx;
      let tx1 = (minX - ox) * invX;
      let tx2 = (maxX - ox) * invX;
      if (tx1 > tx2) {
        const tmp = tx1;
        tx1 = tx2;
        tx2 = tmp;
      }
      tmin = Math.max(tmin, tx1);
      tmax = Math.min(tmax, tx2);
      if (tmin > tmax) {
        continue;
      }
    }

    if (Math.abs(ndy) < 1e-8) {
      if (oy < minY || oy > maxY) {
        continue;
      }
    } else {
      const invY = 1 / ndy;
      let ty1 = (minY - oy) * invY;
      let ty2 = (maxY - oy) * invY;
      if (ty1 > ty2) {
        const tmp = ty1;
        ty1 = ty2;
        ty2 = tmp;
      }
      tmin = Math.max(tmin, ty1);
      tmax = Math.min(tmax, ty2);
      if (tmin > tmax) {
        continue;
      }
    }

    if (tmin >= 0 && tmin <= maxDist && (!closest || tmin < closest.dist)) {
      closest = {
        block,
        hitX: ox + ndx * tmin,
        hitY: oy + ndy * tmin,
        dist: tmin
      };
    }
  }

  return closest;
}
