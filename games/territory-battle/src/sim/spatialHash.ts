import { ARENA_SIZE, ARENA_X, ARENA_Y } from './types';

/**
 * Fixed-bucket 2D spatial hash over the 960×960 arena with zero steady-state allocations.
 */
export class SpatialHashGrid<T extends { x: number; y: number }> {
  private readonly cols: number;
  private readonly rows: number;
  private readonly cellSize: number;
  private readonly buckets: T[][];

  constructor(cellSize = 80) {
    this.cellSize = Math.max(16, cellSize);
    this.cols = Math.max(1, Math.ceil(ARENA_SIZE / this.cellSize));
    this.rows = Math.max(1, Math.ceil(ARENA_SIZE / this.cellSize));
    const total = this.cols * this.rows;
    this.buckets = new Array<T[]>(total);
    for (let i = 0; i < total; i += 1) {
      this.buckets[i] = [];
    }
  }

  clear(): void {
    for (let i = 0; i < this.buckets.length; i += 1) {
      this.buckets[i]!.length = 0;
    }
  }

  private clampCol(x: number): number {
    const col = Math.floor((x - ARENA_X) / this.cellSize);
    return col < 0 ? 0 : col >= this.cols ? this.cols - 1 : col;
  }

  private clampRow(y: number): number {
    const row = Math.floor((y - ARENA_Y) / this.cellSize);
    return row < 0 ? 0 : row >= this.rows ? this.rows - 1 : row;
  }

  insert(item: T): void {
    const col = this.clampCol(item.x);
    const row = this.clampRow(item.y);
    this.buckets[row * this.cols + col]!.push(item);
  }

  query(x: number, y: number, radius: number, out: T[]): T[] {
    out.length = 0;
    const minCol = this.clampCol(x - radius);
    const maxCol = this.clampCol(x + radius);
    const minRow = this.clampRow(y - radius);
    const maxRow = this.clampRow(y + radius);
    const rSq = radius * radius;

    for (let r = minRow; r <= maxRow; r += 1) {
      const rowOffset = r * this.cols;
      for (let c = minCol; c <= maxCol; c += 1) {
        const bucket = this.buckets[rowOffset + c]!;
        for (let i = 0; i < bucket.length; i += 1) {
          const item = bucket[i]!;
          const dx = item.x - x;
          const dy = item.y - y;
          if (dx * dx + dy * dy <= rSq) {
            out.push(item);
          }
        }
      }
    }

    return out;
  }
}
