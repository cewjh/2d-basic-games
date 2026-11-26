export interface SeededRng {
  readonly seed: number;
  next(): number;
  range(min: number, max: number): number;
  int(min: number, maxInclusive: number): number;
  pick<T>(items: readonly T[]): T;
}

/**
 * Creates a deterministic Mulberry32 PRNG from a 32-bit seed.
 */
export function createRng(seed: number): SeededRng {
  const normalizedSeed = seed >>> 0;
  let state = normalizedSeed;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (min: number, max: number): number => {
    if (min > max) {
      throw new RangeError(`Invalid range: min (${min}) > max (${max})`);
    }
    return min + next() * (max - min);
  };

  const int = (min: number, maxInclusive: number): number => {
    if (!Number.isInteger(min) || !Number.isInteger(maxInclusive) || min > maxInclusive) {
      throw new RangeError(
        `Invalid integer bounds: min (${min}), maxInclusive (${maxInclusive})`
      );
    }
    const span = maxInclusive - min + 1;
    return min + Math.floor(next() * span);
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty array.');
    }
    const index = Math.floor(next() * items.length);
    return items[index] as T;
  };

  return {
    seed: normalizedSeed,
    next,
    range,
    int,
    pick
  };
}
