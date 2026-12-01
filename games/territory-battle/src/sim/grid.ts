import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  CELL_NEUTRAL,
  CELL_WALL,
  type GridSize,
  type MapLayout,
  type TerritoryGridState
} from './types';

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function assignQuadrantSlot(col: number, row: number, size: number, teamCount: number): number {
  const half = size / 2;
  const right = col >= half;
  const bottom = row >= half;
  if (teamCount <= 2) {
    return right === bottom ? 1 : 2;
  }
  if (teamCount === 3) {
    if (!right && !bottom) return 1;
    if (right && !bottom) return 2;
    if (!right && bottom) return 3;
    return CELL_NEUTRAL;
  }
  if (!right && !bottom) return 1;
  if (right && !bottom) return 2;
  if (!right && bottom) return 3;
  return 4;
}

function assignSplitSlot(col: number, size: number, teamCount: number): number {
  const band = Math.floor((col * teamCount) / size);
  return clampInt(band + 1, 1, teamCount);
}

/**
 * 120-degree symmetric 3-sector partition around the arena center so every
 * faction shares an equal boundary with both other factions (critical for RPS).
 */
function assignTriSectorSlot(col: number, row: number, size: number): number {
  const half = size / 2;
  const dx = col + 0.5 - half;
  const dy = row + 0.5 - half;
  const angle = Math.atan2(dy, dx);
  // Rotate so slot 1 occupies the top/upper-left, slot 2 upper-right, slot 3 bottom
  const norm = ((angle + Math.PI * 0.5) + Math.PI * 2) % (Math.PI * 2);
  if (norm < (Math.PI * 2) / 3) return 2;
  if (norm < (Math.PI * 4) / 3) return 3;
  return 1;
}

function assignAsymmetricSlot(col: number, row: number, size: number, teamCount: number): number {
  const strongholdSide = Math.max(3, Math.round(size * Math.sqrt(0.12)));
  if (col < strongholdSide && row < strongholdSide) {
    return 1;
  }
  if (teamCount <= 2) {
    return 2;
  }
  const opponents = teamCount - 1;
  const band = Math.floor((row * opponents) / size);
  return clampInt(band + 2, 2, teamCount);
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
  teamCount: number
): TerritoryGridState {
  const safeTeams = clampInt(teamCount, 2, 4);
  const cells = new Uint8Array(size * size);
  const cellSize = ARENA_SIZE / size;

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const idx = row * size + col;
      switch (layout) {
        case 'quadrants':
        case 'cross-walls':
          cells[idx] = assignQuadrantSlot(col, row, size, safeTeams);
          break;
        case 'asymmetric':
          cells[idx] = assignAsymmetricSlot(col, row, size, safeTeams);
          break;
        case 'pillars':
          cells[idx] =
            safeTeams === 3
              ? assignTriSectorSlot(col, row, size)
              : assignSplitSlot(col, size, safeTeams);
          break;
        case 'split':
        default:
          cells[idx] = assignSplitSlot(col, size, safeTeams);
          break;
      }
    }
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
