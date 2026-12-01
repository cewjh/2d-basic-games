import { createRng } from '@games/core';
import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  CELL_WALL,
  type GridSize,
  type MapLayout,
  type TerritoryGridState
} from './types';

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes the canonical symmetric radial angle for team `index` among `teamCount` teams.
 * Produces Left/Right for N=2, 120-deg tri-sectors for N=3, and 4 corners for N=4.
 */
export function computeTeamAngle(index: number, teamCount: number): number {
  const safeN = Math.max(1, teamCount);
  const base = -Math.PI + ((safeN - 2) / safeN) * (Math.PI / 2);
  return base + (index * Math.PI * 2) / safeN;
}

function generateDynamicVoronoiSeeds(
  size: number,
  teamCount: number,
  organicSeed?: number
): Array<{ x: number; y: number }> {
  const half = size / 2;
  const seeds: Array<{ x: number; y: number }> = [];
  const rng = organicSeed !== undefined ? createRng(organicSeed) : null;
  const rotOffset = rng ? rng.range(0, Math.PI * 2) : 0;

  for (let k = 0; k < teamCount; k += 1) {
    const baseAngle = computeTeamAngle(k, teamCount) + rotOffset;
    const angle = rng ? baseAngle + rng.range(-0.18, 0.18) : baseAngle;
    const radius = rng ? size * rng.range(0.24, 0.36) : size * 0.32;
    seeds.push({
      x: half + Math.cos(angle) * radius,
      y: half + Math.sin(angle) * radius
    });
  }
  return seeds;
}

function assignVoronoiWithLloyd(
  cells: Uint8Array,
  size: number,
  teamCount: number,
  startSlot: number,
  organicSeed?: number,
  isMasked?: (col: number, row: number) => boolean
): void {
  if (teamCount <= 1) {
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (isMasked?.(col, row)) continue;
        cells[row * size + col] = startSlot;
      }
    }
    return;
  }

  const seeds = generateDynamicVoronoiSeeds(size, teamCount, organicSeed);
  const iterations = organicSeed !== undefined ? 3 : 1;
  const sumX = new Float64Array(teamCount);
  const sumY = new Float64Array(teamCount);
  const counts = new Int32Array(teamCount);

  for (let iter = 0; iter < iterations; iter += 1) {
    sumX.fill(0);
    sumY.fill(0);
    counts.fill(0);

    for (let row = 0; row < size; row += 1) {
      const py = row + 0.5;
      for (let col = 0; col < size; col += 1) {
        if (isMasked?.(col, row)) continue;
        const px = col + 0.5;
        let bestIdx = 0;
        let bestDistSq = Infinity;
        for (let k = 0; k < teamCount; k += 1) {
          const dx = px - seeds[k]!.x;
          const dy = py - seeds[k]!.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = k;
          }
        }
        cells[row * size + col] = startSlot + bestIdx;
        sumX[bestIdx] = (sumX[bestIdx] ?? 0) + px;
        sumY[bestIdx] = (sumY[bestIdx] ?? 0) + py;
        counts[bestIdx] = (counts[bestIdx] ?? 0) + 1;
      }
    }

    if (iter < iterations - 1) {
      for (let k = 0; k < teamCount; k += 1) {
        if (counts[k]! > 0) {
          seeds[k]!.x = sumX[k]! / counts[k]!;
          seeds[k]!.y = sumY[k]! / counts[k]!;
        }
      }
    }
  }
}

function paintSquareWall(
  cells: Uint8Array,
  size: number,
  centerCol: number,
  centerRow: number,
  halfSpan: number
): void {
  const minC = clampInt(centerCol - halfSpan, 0, size - 1);
  const maxC = clampInt(centerCol + halfSpan, 0, size - 1);
  const minR = clampInt(centerRow - halfSpan, 0, size - 1);
  const maxR = clampInt(centerRow + halfSpan, 0, size - 1);
  for (let r = minR; r <= maxR; r += 1) {
    for (let c = minC; c <= maxC; c += 1) {
      cells[r * size + c] = CELL_WALL;
    }
  }
}

export function createGrid(
  size: GridSize,
  layout: MapLayout,
  teamCount: number,
  organicSeed?: number
): TerritoryGridState {
  const safeTeams = clampInt(teamCount, 1, 8);
  const cells = new Uint8Array(size * size);
  const cellSize = ARENA_SIZE / size;

  if (layout === 'asymmetric' && safeTeams >= 2) {
    const strongholdSide = Math.max(3, Math.round(size * Math.sqrt(0.12)));
    for (let row = 0; row < strongholdSide; row += 1) {
      for (let col = 0; col < strongholdSide; col += 1) {
        cells[row * size + col] = 1;
      }
    }
    assignVoronoiWithLloyd(
      cells,
      size,
      safeTeams - 1,
      2,
      organicSeed,
      (col, row) => col < strongholdSide && row < strongholdSide
    );
  } else {
    assignVoronoiWithLloyd(cells, size, safeTeams, 1, organicSeed);
  }

  if (layout === 'pillars') {
    const halfSpan = size >= 40 ? 1 : 0;
    const c1 = Math.round(size * 0.28);
    const c2 = size - 1 - c1;
    const r1 = Math.round(size * 0.28);
    const r2 = size - 1 - r1;
    paintSquareWall(cells, size, c1, r1, halfSpan);
    paintSquareWall(cells, size, c2, r1, halfSpan);
    paintSquareWall(cells, size, c1, r2, halfSpan);
    paintSquareWall(cells, size, c2, r2, halfSpan);
  } else if (layout === 'cross-walls') {
    const mid = Math.floor(size / 2);
    const outerGap = Math.max(3, Math.floor(size * 0.12));
    const innerGap = Math.max(2, Math.floor(size * 0.08));
    for (let i = outerGap; i < size - outerGap; i += 1) {
      if (Math.abs(i - mid) <= innerGap && Math.abs(i - mid) >= 1) {
        continue;
      }
      cells[i * size + mid] = CELL_WALL;
      cells[i * size + (mid - 1)] = CELL_WALL;
      cells[mid * size + i] = CELL_WALL;
      cells[(mid - 1) * size + i] = CELL_WALL;
    }
  }

  let totalPlayable = 0;
  for (let i = 0; i < cells.length; i += 1) {
    if (cells[i] !== CELL_WALL) {
      totalPlayable += 1;
    }
  }

  return {
    size,
    cellSize,
    cells,
    totalPlayable
  };
}

export function clearWallSafeZone(
  grid: TerritoryGridState,
  worldX: number,
  worldY: number,
  radiusCells: number,
  ownerSlot: number
): void {
  const { col, row } = worldToCell(grid, worldX, worldY);
  const span = Math.ceil(radiusCells);
  const rSq = radiusCells * radiusCells;
  for (let dr = -span; dr <= span; dr += 1) {
    for (let dc = -span; dc <= span; dc += 1) {
      if (dc * dc + dr * dr > rSq) {
        continue;
      }
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= grid.size || r < 0 || r >= grid.size) {
        continue;
      }
      const idx = r * grid.size + c;
      if (grid.cells[idx] === CELL_WALL) {
        grid.cells[idx] = ownerSlot;
        grid.totalPlayable += 1;
      }
    }
  }
}

export function worldToCell(
  grid: TerritoryGridState,
  worldX: number,
  worldY: number
): { col: number; row: number } {
  const col = clampInt(Math.floor((worldX - ARENA_X) / grid.cellSize), 0, grid.size - 1);
  const row = clampInt(Math.floor((worldY - ARENA_Y) / grid.cellSize), 0, grid.size - 1);
  return { col, row };
}

export function cellToWorldCenter(
  grid: TerritoryGridState,
  col: number,
  row: number
): { x: number; y: number } {
  return {
    x: ARENA_X + (col + 0.5) * grid.cellSize,
    y: ARENA_Y + (row + 0.5) * grid.cellSize
  };
}

export function getCell(grid: TerritoryGridState, col: number, row: number): number {
  if (col < 0 || col >= grid.size || row < 0 || row >= grid.size) {
    return CELL_WALL;
  }
  return grid.cells[row * grid.size + col] ?? CELL_WALL;
}

export function setCell(
  grid: TerritoryGridState,
  col: number,
  row: number,
  teamSlot: number
): { changed: boolean; previous: number } {
  if (col < 0 || col >= grid.size || row < 0 || row >= grid.size) {
    return { changed: false, previous: CELL_WALL };
  }
  const idx = row * grid.size + col;
  const previous = grid.cells[idx] ?? CELL_WALL;
  if (previous === CELL_WALL || previous === teamSlot) {
    return { changed: false, previous };
  }
  grid.cells[idx] = teamSlot;
  return { changed: true, previous };
}

export interface CapturedCellInfo {
  col: number;
  row: number;
  previous: number;
  x: number;
  y: number;
}

export function captureRadius(
  grid: TerritoryGridState,
  worldX: number,
  worldY: number,
  radiusCells: number,
  teamSlot: number
): CapturedCellInfo[] {
  const center = worldToCell(grid, worldX, worldY);
  const span = Math.ceil(radiusCells);
  const rSq = radiusCells * radiusCells;
  const captured: CapturedCellInfo[] = [];

  for (let dr = -span; dr <= span; dr += 1) {
    for (let dc = -span; dc <= span; dc += 1) {
      if (dc * dc + dr * dr > rSq) {
        continue;
      }
      const c = center.col + dc;
      const r = center.row + dr;
      const res = setCell(grid, c, r, teamSlot);
      if (res.changed) {
        const pos = cellToWorldCenter(grid, c, r);
        captured.push({
          col: c,
          row: r,
          previous: res.previous,
          x: pos.x,
          y: pos.y
        });
      }
    }
  }

  return captured;
}

export function countTeamCells(grid: TerritoryGridState, teamCount: number): number[] {
  const counts = new Array<number>(teamCount + 1).fill(0);
  const cells = grid.cells;
  for (let i = 0; i < cells.length; i += 1) {
    const val = cells[i]!;
    if (val >= 0 && val <= teamCount) {
      counts[val] = (counts[val] ?? 0) + 1;
    }
  }
  return counts;
}
