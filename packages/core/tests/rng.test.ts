import { describe, expect, it } from 'vitest';
import { createRng } from '@games/core';

describe('createRng', () => {
  it('produces identical sequences for identical seeds', () => {
    const a = createRng(42);
    const b = createRng(42);

    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());

    expect(seqA).toEqual(seqB);
  });

  it('diverges for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);

    const seqA = Array.from({ length: 5 }, () => a.next());
    const seqB = Array.from({ length: 5 }, () => b.next());

    expect(seqA).not.toEqual(seqB);
  });

  it('keeps range and int within expected bounds', () => {
    const rng = createRng(12345);
    for (let i = 0; i < 100; i += 1) {
      const f = rng.range(-5, 10);
      expect(f).toBeGreaterThanOrEqual(-5);
      expect(f).toBeLessThan(10);

      const n = rng.int(1, 6);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    }
  });

  it('throws on invalid bounds or empty pick', () => {
    const rng = createRng(99);
    expect(() => rng.range(5, 2)).toThrow(RangeError);
    expect(() => rng.int(5, 2)).toThrow(RangeError);
    expect(() => rng.int(1.5, 4)).toThrow(RangeError);
    expect(() => rng.pick([])).toThrow();
  });

  it('picks items deterministically', () => {
    const items = ['sword', 'dagger', 'spear', 'shield'] as const;
    const a = createRng(777);
    const b = createRng(777);

    const picksA = Array.from({ length: 8 }, () => a.pick(items));
    const picksB = Array.from({ length: 8 }, () => b.pick(items));

    expect(picksA).toEqual(picksB);
    for (const item of picksA) {
      expect(items).toContain(item);
    }
  });
});
