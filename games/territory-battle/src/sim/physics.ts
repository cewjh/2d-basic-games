import type { SeededRng } from '@games/core';
import {
  captureRadius,
  cellToWorldCenter,
  getCell,
  setCell,
  worldToCell,
  type CapturedCellInfo
} from './grid';
import type { SpatialHashGrid } from './spatialHash';
import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  CELL_WALL,
  type BallEntity,
  type CoreEntity,
  type ProjectileEntity,
  type RpsRule,
  type RpsUnitEntity,
  type TerritoryGridState
} from './types';

const MIN_AXIS_FRACTION = 0.14;

export function normalizeVelocityWithAntiAxisLock(
  vx: number,
  vy: number,
  speed: number,
  rng: SeededRng
): { vx: number; vy: number } {
  const safeSpeed = Math.max(10, speed);
  let len = Math.hypot(vx, vy);
  if (len < 1e-6) {
    const angle = rng.range(0, Math.PI * 2);
    vx = Math.cos(angle);
    vy = Math.sin(angle);
    len = 1;
  }

  let nx = (vx / len) * safeSpeed;
  let ny = (vy / len) * safeSpeed;
  const minAxis = safeSpeed * MIN_AXIS_FRACTION;

  if (Math.abs(nx) < minAxis) {
    const sign = nx === 0 ? (rng.next() < 0.5 ? -1 : 1) : Math.sign(nx);
    nx = sign * (minAxis + rng.range(0.02, 0.08) * safeSpeed);
  }
  if (Math.abs(ny) < minAxis) {
    const sign = ny === 0 ? (rng.next() < 0.5 ? -1 : 1) : Math.sign(ny);
    ny = sign * (minAxis + rng.range(0.02, 0.08) * safeSpeed);
  }

  const finalLen = Math.hypot(nx, ny) || 1;
  return {
    vx: (nx / finalLen) * safeSpeed,
    vy: (ny / finalLen) * safeSpeed
  };
}

function reflectOffNormal(
  vx: number,
  vy: number,
  nx: number,
  ny: number,
  speed: number,
  rng: SeededRng
): { vx: number; vy: number } {
  const dot = vx * nx + vy * ny;
  if (dot >= 0) {
    return { vx, vy };
  }
  const rx = vx - 2 * dot * nx;
  const ry = vy - 2 * dot * ny;
  return normalizeVelocityWithAntiAxisLock(rx, ry, speed, rng);
}

export interface CoreHitResult {
  teamSlot: number;
  teamId: string;
  attackerSlot: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  x: number;
  y: number;
  color: string;
}

export interface BallStepResult {
  captured: CapturedCellInfo[];
  coreHits: CoreHitResult[];
}

export function stepBallOnGrid(
  ball: BallEntity,
  grid: TerritoryGridState,
  cores: readonly CoreEntity[],
  targetSpeed: number,
  dt: number,
  rng: SeededRng
): BallStepResult {
  const captured: CapturedCellInfo[] = [];
  const coreHits: CoreHitResult[] = [];

  const speedVec = normalizeVelocityWithAntiAxisLock(ball.vx, ball.vy, targetSpeed, rng);
  ball.vx = speedVec.vx;
  ball.vy = speedVec.vy;

  const totalDist = Math.hypot(ball.vx, ball.vy) * dt;
  const maxStep = Math.max(1.5, Math.min(ball.radius * 0.45, grid.cellSize * 0.45));
  const subSteps = Math.max(1, Math.ceil(totalDist / maxStep));
  const subDt = dt / subSteps;

  const minX = ARENA_X + ball.radius;
  const maxX = ARENA_X + ARENA_SIZE - ball.radius;
  const minY = ARENA_Y + ball.radius;
  const maxY = ARENA_Y + ARENA_SIZE - ball.radius;

  for (let s = 0; s < subSteps; s += 1) {
    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;

    if (ball.x < minX) {
      ball.x = minX;
      const v = reflectOffNormal(ball.vx, ball.vy, 1, 0, targetSpeed, rng);
      ball.vx = v.vx;
      ball.vy = v.vy;
    } else if (ball.x > maxX) {
      ball.x = maxX;
      const v = reflectOffNormal(ball.vx, ball.vy, -1, 0, targetSpeed, rng);
      ball.vx = v.vx;
      ball.vy = v.vy;
    }

    if (ball.y < minY) {
      ball.y = minY;
      const v = reflectOffNormal(ball.vx, ball.vy, 0, 1, targetSpeed, rng);
      ball.vx = v.vx;
      ball.vy = v.vy;
    } else if (ball.y > maxY) {
      ball.y = maxY;
      const v = reflectOffNormal(ball.vx, ball.vy, 0, -1, targetSpeed, rng);
      ball.vx = v.vx;
      ball.vy = v.vy;
    }

    // Check overlapping grid cells for walls & territory captures
    const minCol = Math.max(0, Math.floor((ball.x - ball.radius - ARENA_X) / grid.cellSize));
    const maxCol = Math.min(
      grid.size - 1,
      Math.floor((ball.x + ball.radius - ARENA_X) / grid.cellSize)
    );
    const minRow = Math.max(0, Math.floor((ball.y - ball.radius - ARENA_Y) / grid.cellSize));
    const maxRow = Math.min(
      grid.size - 1,
      Math.floor((ball.y + ball.radius - ARENA_Y) / grid.cellSize)
    );

    const rSq = ball.radius * ball.radius;
    let bouncedThisSubstep = false;

    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        const owner = getCell(grid, col, row);
        const cellX0 = ARENA_X + col * grid.cellSize;
        const cellY0 = ARENA_Y + row * grid.cellSize;
        const cellX1 = cellX0 + grid.cellSize;
        const cellY1 = cellY0 + grid.cellSize;

        const closestX = Math.max(cellX0, Math.min(ball.x, cellX1));
        const closestY = Math.max(cellY0, Math.min(ball.y, cellY1));
        const dx = ball.x - closestX;
        const dy = ball.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq >= rSq) {
          continue;
        }

        if (owner === CELL_WALL) {
          let nx = 0;
          let ny = 0;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            nx = dx / dist;
            ny = dy / dist;
            const overlap = ball.radius - dist;
            ball.x += nx * overlap;
            ball.y += ny * overlap;
          } else {
            const center = cellToWorldCenter(grid, col, row);
            const ox = ball.x - center.x;
            const oy = ball.y - center.y;
            if (Math.abs(ox) >= Math.abs(oy)) {
              nx = ox >= 0 ? 1 : -1;
            } else {
              ny = oy >= 0 ? 1 : -1;
            }
            ball.x += nx * ball.radius * 0.5;
            ball.y += ny * ball.radius * 0.5;
          }
          const v = reflectOffNormal(ball.vx, ball.vy, nx, ny, targetSpeed, rng);
          ball.vx = v.vx;
          ball.vy = v.vy;
          ball.x = Math.max(minX, Math.min(maxX, ball.x));
          ball.y = Math.max(minY, Math.min(maxY, ball.y));
          continue;
        }

        if (owner !== ball.teamSlot) {
          if (ball.giantTimer > 0) {
            const pos = cellToWorldCenter(grid, col, row);
            const swath = captureRadius(grid, pos.x, pos.y, 1.45, ball.teamSlot);
            for (let i = 0; i < swath.length; i += 1) {
              captured.push(swath[i]!);
            }
          } else {
            const res = setCell(grid, col, row, ball.teamSlot);
            if (res.changed) {
              const pos = cellToWorldCenter(grid, col, row);
              captured.push({
                col,
                row,
                previous: res.previous,
                x: pos.x,
                y: pos.y
              });
            }
          }

          if (ball.pierceTimer <= 0 && !bouncedThisSubstep) {
            let nx = 0;
            let ny = 0;
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              nx = dx / dist;
              ny = dy / dist;
            } else {
              const center = cellToWorldCenter(grid, col, row);
              const ox = ball.x - center.x;
              const oy = ball.y - center.y;
              if (Math.abs(ox) >= Math.abs(oy)) {
                nx = ox >= 0 ? 1 : -1;
              } else {
                ny = oy >= 0 ? 1 : -1;
              }
            }
            const v = reflectOffNormal(ball.vx, ball.vy, nx, ny, targetSpeed, rng);
            ball.vx = v.vx;
            ball.vy = v.vy;
            bouncedThisSubstep = true;
          }
        }
      }
    }

    // Capital core collision
    for (let i = 0; i < cores.length; i += 1) {
      const core = cores[i]!;
      if (!core.alive || core.teamSlot === ball.teamSlot) {
        continue;
      }
      const dx = ball.x - core.x;
      const dy = ball.y - core.y;
      const minDist = ball.radius + core.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq) || 1;
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = core.x + nx * minDist;
        ball.y = core.y + ny * minDist;
        const v = reflectOffNormal(ball.vx, ball.vy, nx, ny, targetSpeed, rng);
        ball.vx = v.vx;
        ball.vy = v.vy;

        core.hp = Math.max(0, core.hp - 1);
        core.hitFlash = 0.16;
        const destroyed = core.hp <= 0;
        if (destroyed) {
          core.alive = false;
        }
        coreHits.push({
          teamSlot: core.teamSlot,
          teamId: core.teamId,
          attackerSlot: ball.teamSlot,
          hp: core.hp,
          maxHp: core.maxHp,
          destroyed,
          x: core.x,
          y: core.y,
          color: core.color
        });
      }
    }
  }

  return { captured, coreHits };
}

export interface ProjectileStepResult {
  alive: boolean;
  captured: CapturedCellInfo[];
  bombBlast: { x: number; y: number; radius: number; capturedCount: number } | null;
  coreHit: CoreHitResult | null;
}

export function stepProjectileOnGrid(
  proj: ProjectileEntity,
  grid: TerritoryGridState,
  cores: readonly CoreEntity[],
  dt: number
): ProjectileStepResult {
  const captured: CapturedCellInfo[] = [];
  let bombBlast: { x: number; y: number; radius: number; capturedCount: number } | null = null;
  let coreHit: CoreHitResult | null = null;

  proj.ageSec += dt;
  const totalDist = Math.hypot(proj.vx, proj.vy) * dt;
  const maxStep = Math.max(1.5, Math.min(proj.radius * 0.45, grid.cellSize * 0.45));
  const subSteps = Math.max(1, Math.ceil(totalDist / maxStep));
  const subDt = dt / subSteps;

  const minX = ARENA_X + proj.radius;
  const maxX = ARENA_X + ARENA_SIZE - proj.radius;
  const minY = ARENA_Y + proj.radius;
  const maxY = ARENA_Y + ARENA_SIZE - proj.radius;

  for (let s = 0; s < subSteps; s += 1) {
    proj.x += proj.vx * subDt;
    proj.y += proj.vy * subDt;

    if (proj.x < minX || proj.x > maxX || proj.y < minY || proj.y > maxY) {
      proj.x = Math.max(minX, Math.min(maxX, proj.x));
      proj.y = Math.max(minY, Math.min(maxY, proj.y));
      if (proj.isBomb) {
        const blast = captureRadius(grid, proj.x, proj.y, 3.2, proj.teamSlot);
        for (let i = 0; i < blast.length; i += 1) {
          captured.push(blast[i]!);
        }
        bombBlast = {
          x: proj.x,
          y: proj.y,
          radius: 3.2 * grid.cellSize,
          capturedCount: blast.length
        };
      }
      proj.power = 0;
      return { alive: false, captured, bombBlast, coreHit };
    }

    // Capital core check
    for (let i = 0; i < cores.length; i += 1) {
      const core = cores[i]!;
      if (!core.alive || core.teamSlot === proj.teamSlot) {
        continue;
      }
      const dx = proj.x - core.x;
      const dy = proj.y - core.y;
      const minDist = proj.radius + core.radius;
      if (dx * dx + dy * dy <= minDist * minDist) {
        const dmg = Math.max(1, Math.min(core.hp, proj.power));
        core.hp = Math.max(0, core.hp - dmg);
        core.hitFlash = 0.18;
        const destroyed = core.hp <= 0;
        if (destroyed) {
          core.alive = false;
        }
        coreHit = {
          teamSlot: core.teamSlot,
          teamId: core.teamId,
          attackerSlot: proj.teamSlot,
          hp: core.hp,
          maxHp: core.maxHp,
          destroyed,
          x: core.x,
          y: core.y,
          color: core.color
        };
        if (proj.isBomb) {
          const blast = captureRadius(grid, proj.x, proj.y, 3.2, proj.teamSlot);
          for (let j = 0; j < blast.length; j += 1) {
            captured.push(blast[j]!);
          }
          bombBlast = {
            x: proj.x,
            y: proj.y,
            radius: 3.2 * grid.cellSize,
            capturedCount: blast.length
          };
        }
        proj.power = 0;
        return { alive: false, captured, bombBlast, coreHit };
      }
    }

    const { col, row } = worldToCell(grid, proj.x, proj.y);
    const owner = getCell(grid, col, row);

    if (owner === CELL_WALL) {
      if (proj.isBomb) {
        const blast = captureRadius(grid, proj.x, proj.y, 3.2, proj.teamSlot);
        for (let i = 0; i < blast.length; i += 1) {
          captured.push(blast[i]!);
        }
        bombBlast = {
          x: proj.x,
          y: proj.y,
          radius: 3.2 * grid.cellSize,
          capturedCount: blast.length
        };
      }
      proj.power = 0;
      return { alive: false, captured, bombBlast, coreHit };
    }

    if (owner !== proj.teamSlot) {
      if (proj.isBomb) {
        const blast = captureRadius(grid, proj.x, proj.y, 3.2, proj.teamSlot);
        for (let i = 0; i < blast.length; i += 1) {
          captured.push(blast[i]!);
        }
        bombBlast = {
          x: proj.x,
          y: proj.y,
          radius: 3.2 * grid.cellSize,
          capturedCount: blast.length
        };
        proj.power = 0;
        return { alive: false, captured, bombBlast, coreHit };
      }

      const prevPower = proj.power;
      const res = setCell(grid, col, row, proj.teamSlot);
      if (res.changed) {
        const pos = cellToWorldCenter(grid, col, row);
        captured.push({
          col,
          row,
          previous: res.previous,
          x: pos.x,
          y: pos.y
        });
      }
      // Heavy shells retain penetration momentum so big wheel jackpots carve deep lanes toward cores
      const stepMod = prevPower >= 8 ? 3 : prevPower >= 4 ? 2 : 1;
      if (stepMod === 1 || (col + row) % stepMod === 0) {
        proj.power -= 1;
      }

      if (proj.power >= 7) {
        const neighbors = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ] as const;
        let splashed = 0;
        for (let n = 0; n < neighbors.length && splashed < 2; n += 1) {
          const nc = col + neighbors[n]![0];
          const nr = row + neighbors[n]![1];
          const nRes = setCell(grid, nc, nr, proj.teamSlot);
          if (nRes.changed) {
            const nPos = cellToWorldCenter(grid, nc, nr);
            captured.push({
              col: nc,
              row: nr,
              previous: nRes.previous,
              x: nPos.x,
              y: nPos.y
            });
            splashed += 1;
          }
        }
      }

      if (proj.power <= 0) {
        return { alive: false, captured, bombBlast, coreHit };
      }
    }
  }

  return { alive: proj.power > 0, captured, bombBlast, coreHit };
}

function integrateUnitAndPaintTile(
  u: RpsUnitEntity,
  grid: TerritoryGridState,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  dt: number,
  captured: CapturedCellInfo[]
): void {
  // 2 substeps + CELL_WALL AABB resolution
  for (let s = 0; s < 2; s += 1) {
    u.x += u.vx * (dt * 0.5);
    u.y += u.vy * (dt * 0.5);

    if (u.x < minX) {
      u.x = minX;
      u.vx = Math.abs(u.vx);
    } else if (u.x > maxX) {
      u.x = maxX;
      u.vx = -Math.abs(u.vx);
    }
    if (u.y < minY) {
      u.y = minY;
      u.vy = Math.abs(u.vy);
    } else if (u.y > maxY) {
      u.y = maxY;
      u.vy = -Math.abs(u.vy);
    }

    const cMin = Math.max(0, Math.floor((u.x - u.radius - ARENA_X) / grid.cellSize));
    const cMax = Math.min(grid.size - 1, Math.floor((u.x + u.radius - ARENA_X) / grid.cellSize));
    const rMin = Math.max(0, Math.floor((u.y - u.radius - ARENA_Y) / grid.cellSize));
    const rMax = Math.min(grid.size - 1, Math.floor((u.y + u.radius - ARENA_Y) / grid.cellSize));
    const rSq = u.radius * u.radius;

    for (let r = rMin; r <= rMax; r += 1) {
      for (let c = cMin; c <= cMax; c += 1) {
        if (getCell(grid, c, r) !== CELL_WALL) {
          continue;
        }
        const cx0 = ARENA_X + c * grid.cellSize;
        const cy0 = ARENA_Y + r * grid.cellSize;
        const closestX = Math.max(cx0, Math.min(u.x, cx0 + grid.cellSize));
        const closestY = Math.max(cy0, Math.min(u.y, cy0 + grid.cellSize));
        const dx = u.x - closestX;
        const dy = u.y - closestY;
        const distSq = dx * dx + dy * dy;
        if (distSq < rSq) {
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            u.x += nx * (u.radius - dist);
            u.y += ny * (u.radius - dist);
            const dot = u.vx * nx + u.vy * ny;
            if (dot < 0) {
              u.vx -= 1.6 * dot * nx;
              u.vy -= 1.6 * dot * ny;
            }
          } else {
            const center = cellToWorldCenter(grid, c, r);
            const ox = u.x - center.x;
            const oy = u.y - center.y;
            if (Math.abs(ox) >= Math.abs(oy)) {
              u.x += (ox >= 0 ? 1 : -1) * u.radius;
            } else {
              u.y += (oy >= 0 ? 1 : -1) * u.radius;
            }
          }
        }
      }
    }
  }

  // Paint territory cell underneath unit
  const cellCoord = worldToCell(grid, u.x, u.y);
  const res = setCell(grid, cellCoord.col, cellCoord.row, u.teamSlot);
  if (res.changed) {
    const pos = cellToWorldCenter(grid, cellCoord.col, cellCoord.row);
    captured.push({
      col: cellCoord.col,
      row: cellCoord.row,
      previous: res.previous,
      x: pos.x,
      y: pos.y
    });
  }
}

function compactEliminatedUnits(units: RpsUnitEntity[], eliminatedSet: Set<RpsUnitEntity>): void {
  if (eliminatedSet.size === 0) {
    return;
  }
  let writeIdx = 0;
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i]!;
    if (!eliminatedSet.has(u)) {
      units[writeIdx] = u;
      writeIdx += 1;
    }
  }
  units.length = writeIdx;
}

const CONTEXT_DIR_COUNT = 12;
const CTX_COS = new Float64Array(CONTEXT_DIR_COUNT);
const CTX_SIN = new Float64Array(CONTEXT_DIR_COUNT);
for (let k = 0; k < CONTEXT_DIR_COUNT; k += 1) {
  const angle = (k * Math.PI * 2) / CONTEXT_DIR_COUNT;
  CTX_COS[k] = Math.cos(angle);
  CTX_SIN[k] = Math.sin(angle);
}
const INTEREST_MAP = new Float64Array(CONTEXT_DIR_COUNT);
const DANGER_MAP = new Float64Array(CONTEXT_DIR_COUNT);

function writeContextDirectional(
  map: Float64Array,
  dirX: number,
  dirY: number,
  weight: number,
  minDot = 0
): void {
  if (weight <= 0) return;
  for (let k = 0; k < CONTEXT_DIR_COUNT; k += 1) {
    const dot = dirX * CTX_COS[k]! + dirY * CTX_SIN[k]!;
    if (dot > minDot) {
      const candidate = dot * weight;
      if (candidate > map[k]!) {
        map[k] = candidate;
      }
    }
  }
}

function addContextInterest(dirX: number, dirY: number, weight: number): void {
  if (weight <= 0) return;
  for (let k = 0; k < CONTEXT_DIR_COUNT; k += 1) {
    const dot = dirX * CTX_COS[k]! + dirY * CTX_SIN[k]!;
    if (dot > 0) {
      INTEREST_MAP[k] = Math.min(2.4, INTEREST_MAP[k]! + dot * weight);
    }
  }
}

function computeSwarmEdge(
  unit: RpsUnitEntity,
  dirToOpponentX: number,
  dirToOpponentY: number,
  allySupportCount: number,
  grid: TerritoryGridState,
  rng: SeededRng
): number {
  const cell = worldToCell(grid, unit.x, unit.y);
  const homeBonus = getCell(grid, cell.col, cell.row) === unit.teamSlot ? 0.75 : 0;
  const allyBonus = Math.min(3, allySupportCount) * 0.28;
  const vLen = Math.hypot(unit.vx, unit.vy) || 1;
  const chargeDot = Math.max(0, (unit.vx / vLen) * dirToOpponentX + (unit.vy / vLen) * dirToOpponentY);
  return homeBonus + allyBonus + chargeDot * 0.35 + rng.range(-0.45, 0.45);
}

/**
 * Flexible 2-4 custom-team swarm simulation using 12-direction Context Steering
 * and unified unitHp (1 = instant touch, 2-6 = HP combat with knockback).
 */
export function stepSwarmUnits(
  units: RpsUnitEntity[],
  spatialHash: SpatialHashGrid<RpsUnitEntity>,
  grid: TerritoryGridState,
  unitSpeed: number,
  rpsRule: RpsRule,
  unitHp: number,
  endgameSurge: boolean,
  dt: number,
  rng: SeededRng
): RpsStepResult {
  const captured: CapturedCellInfo[] = [];
  const conversions: RpsStepResult['conversions'] = [];
  const eliminations: RpsStepResult['eliminations'] = [];

  spatialHash.clear();
  for (let i = 0; i < units.length; i += 1) {
    spatialHash.insert(units[i]!);
  }

  const safeUnitHp = Math.max(1, Math.min(6, Math.round(unitHp)));
  const nearby: RpsUnitEntity[] = [];
  const chaseSpeed = unitSpeed * (endgameSurge ? 1.24 : 1.0);
  const engageRadius = endgameSurge ? 240 : 155;
  const queryRadius = Math.max(engageRadius, 140);
  const minX = ARENA_X + 20;
  const maxX = ARENA_X + ARENA_SIZE - 20;
  const minY = ARENA_Y + 20;
  const maxY = ARENA_Y + ARENA_SIZE - 20;

  // Build distributed live frontier points per team (capped at <=28 pts/team) once per tick
  const rawFrontiers: Array<Array<{ x: number; y: number }>> = Array.from({ length: 9 }, () => []);
  const gridSize = grid.size;
  const cells = grid.cells;
  for (let r = 0; r < gridSize; r += 1) {
    const rowOff = r * gridSize;
    for (let c = 0; c < gridSize; c += 1) {
      const owner = cells[rowOff + c]!;
      if (owner < 1 || owner >= 9 || owner === CELL_WALL) continue;
      const hasDiffNeighbor =
        (c + 1 < gridSize && cells[rowOff + c + 1] !== CELL_WALL && cells[rowOff + c + 1] !== owner) ||
        (c - 1 >= 0 && cells[rowOff + c - 1] !== CELL_WALL && cells[rowOff + c - 1] !== owner) ||
        (r + 1 < gridSize && cells[(r + 1) * gridSize + c] !== CELL_WALL && cells[(r + 1) * gridSize + c] !== owner) ||
        (r - 1 >= 0 && cells[(r - 1) * gridSize + c] !== CELL_WALL && cells[(r - 1) * gridSize + c] !== owner);
      if (hasDiffNeighbor) {
        rawFrontiers[owner]!.push(cellToWorldCenter(grid, c, r));
      }
    }
  }

  const frontiersBySlot: Array<Array<{ x: number; y: number; alliesNear: number }>> = Array.from(
    { length: 9 },
    () => []
  );
  for (let s = 1; s < 9; s += 1) {
    const arr = rawFrontiers[s]!;
    if (arr.length === 0) continue;
    const count = Math.min(28, arr.length);
    const step = arr.length / count;
    const sampled: Array<{ x: number; y: number; alliesNear: number }> = [];
    for (let k = 0; k < count; k += 1) {
      const pt = arr[Math.floor(k * step)]!;
      spatialHash.query(pt.x, pt.y, 70, nearby);
      let alliesNear = 0;
      for (let q = 0; q < nearby.length; q += 1) {
        if (nearby[q]!.teamSlot === s) alliesNear += 1;
      }
      sampled.push({ x: pt.x, y: pt.y, alliesNear });
    }
    frontiersBySlot[s] = sampled;
  }

  // Steering & movement pass (12-direction Frontier Push context maps)
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i]!;
    if (u.convertFlash > 0) {
      u.convertFlash = Math.max(0, u.convertFlash - dt);
    }
    if (u.convertCooldown > 0) {
      u.convertCooldown = Math.max(0, u.convertCooldown - dt);
    }
    if (u.hitFlash && u.hitFlash > 0) {
      u.hitFlash = Math.max(0, u.hitFlash - dt);
    }

    INTEREST_MAP.fill(0);
    DANGER_MAP.fill(0);

    // Subtle forward persistence keeps movement smooth & calm without frantic jitter
    const curVLen = Math.hypot(u.vx, u.vy);
    if (curVLen > 1e-4) {
      addContextInterest(u.vx / curVLen, u.vy / curVLen, 0.28);
    }

    spatialHash.query(u.x, u.y, queryRadius, nearby);

    let hasNearbyAlly = false;
    let bestLocalEnemyScore = Infinity;
    let bestLocalNx = 0;
    let bestLocalNy = 0;
    let bestLocalDist = 0;
    let bestLocalBonus = 1;
    let threatX = 0;
    let threatY = 0;
    let threatWeight = 0;
    const isLowHpRetreat = !endgameSurge && safeUnitHp >= 2 && (u.hp ?? safeUnitHp) === 1;

    for (let j = 0; j < nearby.length; j += 1) {
      const other = nearby[j]!;
      if (other === u) continue;

      const dx = other.x - u.x;
      const dy = other.y - u.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < 1e-4) continue;
      const d = Math.sqrt(dSq);
      const nx = dx / d;
      const ny = dy / d;

      if (other.teamSlot === u.teamSlot) {
        if (d < 140) hasNearbyAlly = true;
        const minSep = (u.radius + other.radius) * 1.48;
        if (d < minSep) {
          const frac = (minSep - d) / minSep;
          writeContextDirectional(DANGER_MAP, nx, ny, frac * 1.35, 0.1);
          addContextInterest(-nx, -ny, frac * 0.55);
        }
      } else if (d <= engageRadius) {
        const otherMax = other.maxHp ?? safeUnitHp;
        const otherHp = other.hp ?? otherMax;
        const weakenedBonus = 1 + Math.max(0, otherMax - otherHp) * 0.25;
        const score = d / weakenedBonus;
        if (score < bestLocalEnemyScore) {
          bestLocalEnemyScore = score;
          bestLocalNx = nx;
          bestLocalNy = ny;
          bestLocalDist = d;
          bestLocalBonus = weakenedBonus;
        }

        if (isLowHpRetreat && d < 95) {
          const tw = 0.7 * (1 - d / 110);
          if (tw > threatWeight) {
            threatWeight = tw;
            threatX = nx;
            threatY = ny;
          }
        }
      }
    }

    if (isLowHpRetreat && hasNearbyAlly && threatWeight > 0) {
      writeContextDirectional(DANGER_MAP, threatX, threatY, threatWeight, 0.15);
    }

    // Melee/frontline duel attack
    const hasMeleeTarget = bestLocalEnemyScore < Infinity;
    if (hasMeleeTarget) {
      const prox = (1 - Math.min(1, bestLocalDist / engageRadius)) * 1.05 + 0.45;
      writeContextDirectional(INTEREST_MAP, bestLocalNx, bestLocalNy, prox * bestLocalBonus, 0);
    }

    // Distributed Frontier Push + global enemy sweep when outside duel range
    if (!hasMeleeTarget) {
      let enemyCount = 0;
      let bestDistSq = Infinity;
      let bestDx = 0;
      let bestDy = 0;
      for (let j = 0; j < units.length; j += 1) {
        const other = units[j]!;
        if (other.teamSlot === u.teamSlot) continue;
        enemyCount += 1;
        const dx = other.x - u.x;
        const dy = other.y - u.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestDx = dx;
          bestDy = dy;
        }
      }

      const teamFrontier = frontiersBySlot[u.teamSlot]!;
      const huntDirectly = enemyCount <= 3 || teamFrontier.length === 0;
      if (!huntDirectly) {
        let bestScore = Infinity;
        let bestFx = 0;
        let bestFy = 0;
        for (let f = 0; f < teamFrontier.length; f += 1) {
          const pt = teamFrontier[f]!;
          const dist = Math.hypot(pt.x - u.x, pt.y - u.y);
          const crowd = Math.max(0, pt.alliesNear - (dist <= 70 ? 1 : 0));
          const fScore = dist + crowd * 115;
          if (fScore < bestScore) {
            bestScore = fScore;
            bestFx = pt.x;
            bestFy = pt.y;
          }
        }
        const fdx = bestFx - u.x;
        const fdy = bestFy - u.y;
        const fDist = Math.hypot(fdx, fdy);
        if (fDist > 4) {
          writeContextDirectional(INTEREST_MAP, fdx / fDist, fdy / fDist, 1.05, 0);
        }
      }

      if (bestDistSq < Infinity && bestDistSq > 1e-4) {
        const d = Math.sqrt(bestDistSq);
        writeContextDirectional(
          INTEREST_MAP,
          bestDx / d,
          bestDy / d,
          huntDirectly ? 1.25 : 0.25,
          0
        );
      }
    }

    // Boundary and obstacle wall danger so units glide smoothly around borders and pillars
    const wallMargin = 46;
    if (u.x - ARENA_X < wallMargin) {
      writeContextDirectional(DANGER_MAP, -1, 0, ((wallMargin - (u.x - ARENA_X)) / wallMargin) * 1.35, 0.15);
    }
    if (ARENA_X + ARENA_SIZE - u.x < wallMargin) {
      writeContextDirectional(
        DANGER_MAP,
        1,
        0,
        ((wallMargin - (ARENA_X + ARENA_SIZE - u.x)) / wallMargin) * 1.35,
        0.15
      );
    }
    if (u.y - ARENA_Y < wallMargin) {
      writeContextDirectional(DANGER_MAP, 0, -1, ((wallMargin - (u.y - ARENA_Y)) / wallMargin) * 1.35, 0.15);
    }
    if (ARENA_Y + ARENA_SIZE - u.y < wallMargin) {
      writeContextDirectional(
        DANGER_MAP,
        0,
        1,
        ((wallMargin - (ARENA_Y + ARENA_SIZE - u.y)) / wallMargin) * 1.35,
        0.15
      );
    }

    const obsSpan = Math.ceil((wallMargin + grid.cellSize * 0.5) / grid.cellSize);
    const cellCoord = worldToCell(grid, u.x, u.y);
    for (let dr = -obsSpan; dr <= obsSpan; dr += 1) {
      for (let dc = -obsSpan; dc <= obsSpan; dc += 1) {
        const c = cellCoord.col + dc;
        const r = cellCoord.row + dr;
        if (c < 0 || c >= grid.size || r < 0 || r >= grid.size) continue;
        if (getCell(grid, c, r) !== CELL_WALL) continue;
        const wp = cellToWorldCenter(grid, c, r);
        const wdx = wp.x - u.x;
        const wdy = wp.y - u.y;
        const wDist = Math.hypot(wdx, wdy);
        const clearDist = wDist - (u.radius + grid.cellSize * 0.5);
        if (wDist > 1e-4 && clearDist < wallMargin) {
          const wWeight = Math.max(0, (wallMargin - clearDist) / wallMargin) * 1.35;
          writeContextDirectional(DANGER_MAP, wdx / wDist, wdy / wDist, wWeight, 0.15);
        }
      }
    }

    // Evaluate safe slots (mask out directions >= 0.85 danger)
    let minDanger = Infinity;
    let hasSafe = false;
    for (let k = 0; k < CONTEXT_DIR_COUNT; k += 1) {
      const dg = DANGER_MAP[k]!;
      if (dg < minDanger) minDanger = dg;
      if (dg < 0.85) hasSafe = true;
    }

    let dirX = 0;
    let dirY = 0;
    for (let k = 0; k < CONTEXT_DIR_COUNT; k += 1) {
      const dg = DANGER_MAP[k]!;
      if (hasSafe ? dg >= 0.85 : dg > minDanger + 0.05) {
        continue;
      }
      const eff = Math.max(0.02, INTEREST_MAP[k]! - dg * 0.45);
      dirX += CTX_COS[k]! * eff;
      dirY += CTX_SIN[k]! * eff;
    }

    dirX += rng.range(-0.08, 0.08);
    dirY += rng.range(-0.08, 0.08);

    const dirLen = Math.hypot(dirX, dirY);
    let desiredVx = u.vx;
    let desiredVy = u.vy;
    if (dirLen > 1e-4) {
      desiredVx = (dirX / dirLen) * chaseSpeed;
      desiredVy = (dirY / dirLen) * chaseSpeed;
    }

    const blend = Math.min(1, dt * (endgameSurge ? 6.2 : 5.0));
    u.vx += (desiredVx - u.vx) * blend;
    u.vy += (desiredVy - u.vy) * blend;
    const vLen = Math.hypot(u.vx, u.vy) || 1;
    u.vx = (u.vx / vLen) * chaseSpeed;
    u.vy = (u.vy / vLen) * chaseSpeed;

    integrateUnitAndPaintTile(u, grid, minX, maxX, minY, maxY, dt, captured);
  }

  // Pairwise unified clash resolution
  spatialHash.clear();
  const indexByUnit = new Map<RpsUnitEntity, number>();
  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i]!;
    spatialHash.insert(unit);
    indexByUnit.set(unit, i);
  }

  const eliminatedSet = new Set<RpsUnitEntity>();
  const clashedSet = new Set<RpsUnitEntity>();
  const pendingConversions: Array<{ winner: RpsUnitEntity; loser: RpsUnitEntity; nx: number; ny: number }> = [];
  const supportBuf: RpsUnitEntity[] = [];

  for (let i = 0; i < units.length; i += 1) {
    const a = units[i]!;
    if (eliminatedSet.has(a)) continue;

    spatialHash.query(a.x, a.y, 44, nearby);
    for (let j = 0; j < nearby.length; j += 1) {
      const b = nearby[j]!;
      const jIdx = indexByUnit.get(b);
      if (jIdx === undefined || jIdx <= i || eliminatedSet.has(b) || eliminatedSet.has(a)) {
        continue;
      }

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const hitDist = a.radius + b.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq > hitDist * hitDist) continue;

      const dist = Math.sqrt(dSq) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      if (
        a.teamSlot !== b.teamSlot &&
        a.convertCooldown <= 0 &&
        b.convertCooldown <= 0 &&
        a.convertFlash <= 0 &&
        b.convertFlash <= 0 &&
        !clashedSet.has(a) &&
        !clashedSet.has(b)
      ) {
        clashedSet.add(a);
        clashedSet.add(b);

        // Count local ally support within 96 px (excluding self)
        let alliesA = 0;
        let alliesB = 0;
        spatialHash.query((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 118, supportBuf);
        for (let k = 0; k < supportBuf.length; k += 1) {
          const s = supportBuf[k]!;
          if (s === a || s === b || eliminatedSet.has(s)) continue;
          if (s.teamSlot === a.teamSlot && Math.hypot(s.x - a.x, s.y - a.y) <= 96) {
            alliesA += 1;
          } else if (s.teamSlot === b.teamSlot && Math.hypot(s.x - b.x, s.y - b.y) <= 96) {
            alliesB += 1;
          }
        }

        const edgeA = computeSwarmEdge(a, nx, ny, alliesA, grid, rng);
        const edgeB = computeSwarmEdge(b, -nx, -ny, alliesB, grid, rng);
        const aWins = edgeA >= edgeB;
        const winner = aWins ? a : b;
        const loser = aWins ? b : a;
        const winSign = aWins ? 1 : -1;
        const margin = Math.abs(edgeA - edgeB);

        if (safeUnitHp <= 1) {
          loser.hp = 0;
          if (rpsRule === 'conversion') {
            pendingConversions.push({ winner, loser, nx: nx * winSign, ny: ny * winSign });
          } else {
            winner.convertCooldown = 0.32;
            eliminatedSet.add(loser);
            const lCell = worldToCell(grid, loser.x, loser.y);
            const dirs: ReadonlyArray<readonly [number, number]> = [
              [0, 0],
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1]
            ];
            for (const [dc, dr] of dirs) {
              const pRes = setCell(grid, lCell.col + dc, lCell.row + dr, winner.teamSlot);
              if (pRes.changed) {
                const pos = cellToWorldCenter(grid, lCell.col + dc, lCell.row + dr);
                captured.push({
                  col: lCell.col + dc,
                  row: lCell.row + dr,
                  previous: pRes.previous,
                  x: pos.x,
                  y: pos.y
                });
              }
            }
            eliminations.push({
              winnerSlot: winner.teamSlot,
              loserSlot: loser.teamSlot,
              x: loser.x,
              y: loser.y,
              color: winner.color
            });
          }
        } else {
          const dmgToLoser = margin >= 0.9 ? 2 : 1;
          const dmgToWinner = margin >= 1.1 ? 0 : 1;
          const prevLoserHp = loser.hp ?? safeUnitHp;
          const prevWinnerHp = winner.hp ?? safeUnitHp;
          loser.hp = Math.max(0, prevLoserHp - dmgToLoser);
          loser.hitFlash = 0.16;
          winner.hp = Math.max(1, prevWinnerHp - dmgToWinner);
          if (dmgToWinner > 0) {
            winner.hitFlash = 0.14;
          }
          winner.convertCooldown = 0.24;
          loser.convertCooldown = 0.24;

          // Elastic separation & knockback
          const knockX = nx * winSign;
          const knockY = ny * winSign;
          winner.x = Math.max(minX, Math.min(maxX, winner.x - knockX * 8));
          winner.y = Math.max(minY, Math.min(maxY, winner.y - knockY * 8));
          loser.x = Math.max(minX, Math.min(maxX, loser.x + knockX * 8));
          loser.y = Math.max(minY, Math.min(maxY, loser.y + knockY * 8));
          winner.vx = -knockX * chaseSpeed;
          winner.vy = -knockY * chaseSpeed;
          loser.vx = knockX * chaseSpeed;
          loser.vy = knockY * chaseSpeed;

          if (loser.hp <= 0) {
            if (rpsRule === 'conversion') {
              pendingConversions.push({ winner, loser, nx: knockX, ny: knockY });
            } else {
              eliminatedSet.add(loser);
              const lCell = worldToCell(grid, loser.x, loser.y);
              const pRes = setCell(grid, lCell.col, lCell.row, winner.teamSlot);
              if (pRes.changed) {
                const pos = cellToWorldCenter(grid, lCell.col, lCell.row);
                captured.push({
                  col: lCell.col,
                  row: lCell.row,
                  previous: pRes.previous,
                  x: pos.x,
                  y: pos.y
                });
              }
              eliminations.push({
                winnerSlot: winner.teamSlot,
                loserSlot: loser.teamSlot,
                x: loser.x,
                y: loser.y,
                color: winner.color
              });
            }
          }
        }
      }

      if (!eliminatedSet.has(a) && !eliminatedSet.has(b)) {
        const overlap = (hitDist - dist) * 0.85;
        if (overlap > 0) {
          a.x = Math.max(minX, Math.min(maxX, a.x - nx * overlap));
          a.y = Math.max(minY, Math.min(maxY, a.y - ny * overlap));
          b.x = Math.max(minX, Math.min(maxX, b.x + nx * overlap));
          b.y = Math.max(minY, Math.min(maxY, b.y + ny * overlap));
        }
      }
    }
  }

  for (let i = 0; i < pendingConversions.length; i += 1) {
    const { winner, loser, nx, ny } = pendingConversions[i]!;
    const prevSlot = loser.teamSlot;
    loser.teamSlot = winner.teamSlot;
    loser.teamId = winner.teamId;
    loser.color = winner.color;
    loser.accentColor = winner.accentColor;
    loser.avatarUrl = winner.avatarUrl;
    loser.emblem = winner.emblem;
    loser.hp = safeUnitHp;
    loser.maxHp = safeUnitHp;
    loser.hitFlash = 0;
    loser.convertFlash = 0.65;
    loser.convertCooldown = safeUnitHp <= 1 ? 0.48 : 0.24;
    winner.convertCooldown = safeUnitHp <= 1 ? 0.48 : 0.24;

    winner.x = Math.max(minX, Math.min(maxX, winner.x - nx * 11));
    winner.y = Math.max(minY, Math.min(maxY, winner.y - ny * 11));
    loser.x = Math.max(minX, Math.min(maxX, loser.x + nx * 11));
    loser.y = Math.max(minY, Math.min(maxY, loser.y + ny * 11));
    loser.vx = nx * chaseSpeed;
    loser.vy = ny * chaseSpeed;

    conversions.push({
      winnerSlot: winner.teamSlot,
      loserSlot: prevSlot,
      x: loser.x,
      y: loser.y,
      color: winner.color
    });
  }

  compactEliminatedUnits(units, eliminatedSet);

  return { captured, conversions, eliminations };
}

/**
 * Cyclic RPS dominance: 1 (Taş) beats 3 (Makas), 3 (Makas) beats 2 (Kağıt), 2 (Kağıt) beats 1 (Taş).
 */
export function rpsBeats(attackerSlot: number, defenderSlot: number): boolean {
  return (
    (attackerSlot === 1 && defenderSlot === 3) ||
    (attackerSlot === 3 && defenderSlot === 2) ||
    (attackerSlot === 2 && defenderSlot === 1)
  );
}

export interface RpsStepResult {
  captured: CapturedCellInfo[];
  conversions: Array<{
    winnerSlot: number;
    loserSlot: number;
    x: number;
    y: number;
    color: string;
  }>;
  eliminations: Array<{
    winnerSlot: number;
    loserSlot: number;
    x: number;
    y: number;
    color: string;
  }>;
}

export function stepRpsUnits(
  units: RpsUnitEntity[],
  spatialHash: SpatialHashGrid<RpsUnitEntity>,
  grid: TerritoryGridState,
  unitSpeed: number,
  rpsRule: RpsRule,
  endgameSurge: boolean,
  dt: number,
  rng: SeededRng
): RpsStepResult {
  const captured: CapturedCellInfo[] = [];
  const conversions: RpsStepResult['conversions'] = [];
  const eliminations: RpsStepResult['eliminations'] = [];

  spatialHash.clear();
  for (let i = 0; i < units.length; i += 1) {
    spatialHash.insert(units[i]!);
  }

  const nearby: RpsUnitEntity[] = [];
  const chaseSpeed = unitSpeed * (endgameSurge ? 1.22 : 1.0);
  const steerRadius = 240;
  const minX = ARENA_X + 20;
  const maxX = ARENA_X + ARENA_SIZE - 20;
  const minY = ARENA_Y + 20;
  const maxY = ARENA_Y + ARENA_SIZE - 20;

  // Steering & movement pass
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i]!;
    if (u.convertFlash > 0) {
      u.convertFlash = Math.max(0, u.convertFlash - dt);
    }
    if (u.convertCooldown > 0) {
      u.convertCooldown = Math.max(0, u.convertCooldown - dt);
    }

    spatialHash.query(u.x, u.y, steerRadius, nearby);

    let nearestPrey: RpsUnitEntity | null = null;
    let nearestPreyDistSq = Infinity;
    let nearestPred: RpsUnitEntity | null = null;
    let nearestPredDistSq = Infinity;
    let sepX = 0;
    let sepY = 0;

    for (let j = 0; j < nearby.length; j += 1) {
      const other = nearby[j]!;
      if (other === u) {
        continue;
      }
      const dx = other.x - u.x;
      const dy = other.y - u.y;
      const dSq = dx * dx + dy * dy;

      if (other.teamSlot === u.teamSlot) {
        const minSep = (u.radius + other.radius) * 1.65;
        if (dSq > 0.01 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) / minSep;
          sepX -= (dx / d) * push;
          sepY -= (dy / d) * push;
        }
      } else if (rpsBeats(u.teamSlot, other.teamSlot)) {
        if (dSq < nearestPreyDistSq) {
          nearestPreyDistSq = dSq;
          nearestPrey = other;
        }
      } else if (rpsBeats(other.teamSlot, u.teamSlot)) {
        if (dSq < nearestPredDistSq) {
          nearestPredDistSq = dSq;
          nearestPred = other;
        }
      }
    }

    // Fallback global prey lookup if local spatial bucket is empty
    if (!nearestPrey) {
      for (let j = 0; j < units.length; j += 1) {
        const other = units[j]!;
        if (other.teamSlot === u.teamSlot || !rpsBeats(u.teamSlot, other.teamSlot)) {
          continue;
        }
        const dx = other.x - u.x;
        const dy = other.y - u.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < nearestPreyDistSq) {
          nearestPreyDistSq = dSq;
          nearestPrey = other;
        }
      }
    }

    let dirX = 0;
    let dirY = 0;

    if (nearestPrey) {
      const d = Math.sqrt(nearestPreyDistSq) || 1;
      const preyDirX = (nearestPrey.x - u.x) / d;
      const preyDirY = (nearestPrey.y - u.y) / d;
      dirX += preyDirX * 1.25;
      dirY += preyDirY * 1.25;

      if (nearestPred && nearestPredDistSq < 185 * 185) {
        const pd = Math.sqrt(nearestPredDistSq) || 1;
        const predDirX = (nearestPred.x - u.x) / pd;
        const predDirY = (nearestPred.y - u.y) / pd;
        const alignment = predDirX * preyDirX + predDirY * preyDirY;
        if (alignment > 0.2) {
          // Tangential flank perpendicular to the predator toward prey / arena center
          const perpX = -predDirY;
          const perpY = predDirX;
          const centerX = ARENA_X + ARENA_SIZE * 0.5;
          const centerY = ARENA_Y + ARENA_SIZE * 0.5;
          const prefX = preyDirX + (centerX - u.x) / ARENA_SIZE;
          const prefY = preyDirY + (centerY - u.y) / ARENA_SIZE;
          const side = perpX * prefX + perpY * prefY >= 0 ? 1 : -1;
          dirX += perpX * side * 0.55;
          dirY += perpY * side * 0.55;
        }
      }
    }

    if (nearestPred && nearestPredDistSq < 185 * 185) {
      const d = Math.sqrt(nearestPredDistSq) || 1;
      const fearWeight = d < 95 ? 1.55 : 0.95;
      dirX -= ((nearestPred.x - u.x) / d) * fearWeight;
      dirY -= ((nearestPred.y - u.y) / d) * fearWeight;
    }

    // Mild arena boundary repulsion so fleeing units slide along walls instead of corner-locking
    const wallMargin = 48;
    if (u.x - ARENA_X < wallMargin) dirX += 0.65;
    if (ARENA_X + ARENA_SIZE - u.x < wallMargin) dirX -= 0.65;
    if (u.y - ARENA_Y < wallMargin) dirY += 0.65;
    if (ARENA_Y + ARENA_SIZE - u.y < wallMargin) dirY -= 0.65;

    dirX += sepX * 1.45 + rng.range(-0.12, 0.12);
    dirY += sepY * 1.45 + rng.range(-0.12, 0.12);

    const dirLen = Math.hypot(dirX, dirY);
    const targetSpeed = nearestPrey ? chaseSpeed : unitSpeed * 0.9;
    let desiredVx = u.vx;
    let desiredVy = u.vy;
    if (dirLen > 1e-4) {
      desiredVx = (dirX / dirLen) * targetSpeed;
      desiredVy = (dirY / dirLen) * targetSpeed;
    }

    const blend = Math.min(1, dt * 8.5);
    u.vx += (desiredVx - u.vx) * blend;
    u.vy += (desiredVy - u.vy) * blend;
    const vLen = Math.hypot(u.vx, u.vy) || 1;
    u.vx = (u.vx / vLen) * targetSpeed;
    u.vy = (u.vy / vLen) * targetSpeed;

    integrateUnitAndPaintTile(u, grid, minX, maxX, minY, maxY, dt, captured);
  }

  // Rebuild hash with post-step positions for exact symmetric contact resolution
  spatialHash.clear();
  const indexByUnit = new Map<RpsUnitEntity, number>();
  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i]!;
    spatialHash.insert(unit);
    indexByUnit.set(unit, i);
  }

  const eliminatedSet = new Set<RpsUnitEntity>();
  const convertedSet = new Set<RpsUnitEntity>();
  const attackedThisTick = new Set<RpsUnitEntity>();
  const pendingConversions: Array<{
    winner: RpsUnitEntity;
    loser: RpsUnitEntity;
    nx: number;
    ny: number;
  }> = [];
  const contactRadius = 42;

  for (let i = 0; i < units.length; i += 1) {
    const a = units[i]!;
    if (eliminatedSet.has(a)) {
      continue;
    }
    spatialHash.query(a.x, a.y, contactRadius, nearby);
    for (let j = 0; j < nearby.length; j += 1) {
      const b = nearby[j]!;
      const jIdx = indexByUnit.get(b);
      if (jIdx === undefined || jIdx <= i || eliminatedSet.has(b) || eliminatedSet.has(a)) {
        continue;
      }
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const hitDist = a.radius + b.radius;
      const dSq = dx * dx + dy * dy;
      if (dSq > hitDist * hitDist) {
        continue;
      }

      let winner: RpsUnitEntity | null = null;
      let loser: RpsUnitEntity | null = null;
      if (rpsBeats(a.teamSlot, b.teamSlot)) {
        winner = a;
        loser = b;
      } else if (rpsBeats(b.teamSlot, a.teamSlot)) {
        winner = b;
        loser = a;
      }

      const dist = Math.sqrt(dSq) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      if (
        winner &&
        loser &&
        winner.convertFlash <= 0 &&
        winner.convertCooldown <= 0 &&
        !attackedThisTick.has(winner) &&
        !convertedSet.has(winner) &&
        !convertedSet.has(loser)
      ) {
        if (rpsRule === 'conversion') {
          attackedThisTick.add(winner);
          convertedSet.add(loser);
          const sign = winner === a ? 1 : -1;
          pendingConversions.push({ winner, loser, nx: nx * sign, ny: ny * sign });
        } else {
          attackedThisTick.add(winner);
          winner.convertCooldown = 0.16;
          eliminatedSet.add(loser);
          eliminations.push({
            winnerSlot: winner.teamSlot,
            loserSlot: loser.teamSlot,
            x: loser.x,
            y: loser.y,
            color: winner.color
          });
        }
      }

      // Stronger pairwise separation so clustered units don't stack into a single glued blob
      if (!eliminatedSet.has(a) && !eliminatedSet.has(b)) {
        const overlap = (hitDist - dist) * 0.85;
        if (overlap > 0) {
          a.x = Math.max(minX, Math.min(maxX, a.x - nx * overlap));
          a.y = Math.max(minY, Math.min(maxY, a.y - ny * overlap));
          b.x = Math.max(minX, Math.min(maxX, b.x + nx * overlap));
          b.y = Math.max(minY, Math.min(maxY, b.y + ny * overlap));
        }
      }
    }
  }

  // Apply buffered conversions simultaneously after the contact loop (prevents same-tick chains)
  for (let i = 0; i < pendingConversions.length; i += 1) {
    const { winner, loser, nx, ny } = pendingConversions[i]!;
    const prevSlot = loser.teamSlot;
    loser.teamSlot = winner.teamSlot;
    loser.teamId = winner.teamId;
    loser.color = winner.color;
    loser.accentColor = winner.accentColor;
    loser.avatarUrl = winner.avatarUrl;
    loser.emblem = winner.emblem;
    loser.convertFlash = 0.6;
    winner.convertCooldown = 0.16;

    // Push winner and newly converted unit apart so they scatter cleanly
    winner.x = Math.max(minX, Math.min(maxX, winner.x - nx * 10));
    winner.y = Math.max(minY, Math.min(maxY, winner.y - ny * 10));
    loser.x = Math.max(minX, Math.min(maxX, loser.x + nx * 10));
    loser.y = Math.max(minY, Math.min(maxY, loser.y + ny * 10));
    loser.vx = nx * chaseSpeed;
    loser.vy = ny * chaseSpeed;

    conversions.push({
      winnerSlot: winner.teamSlot,
      loserSlot: prevSlot,
      x: loser.x,
      y: loser.y,
      color: winner.color
    });
  }

  compactEliminatedUnits(units, eliminatedSet);

  return { captured, conversions, eliminations };
}
