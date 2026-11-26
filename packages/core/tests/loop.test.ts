import { describe, expect, it } from 'vitest';
import { FixedStepClock } from '@games/core';

describe('FixedStepClock', () => {
  it('advances fixed 120Hz steps deterministically', () => {
    const clock = new FixedStepClock({ hz: 120, maxSubSteps: 8 });
    const ticks: number[] = [];

    const executed = clock.advance(1 / 60, (_dt, tick) => {
      ticks.push(tick);
    });

    expect(executed).toBe(2);
    expect(ticks).toEqual([1, 2]);
    expect(clock.tick).toBe(2);
    expect(clock.elapsedSec).toBeCloseTo(2 / 120, 8);
  });

  it('caps substeps at maxSubSteps to prevent spiral of death', () => {
    const clock = new FixedStepClock({ hz: 120, maxSubSteps: 4 });
    const executed = clock.advance(1.0, () => {});

    expect(executed).toBe(4);
    expect(clock.tick).toBe(4);
  });

  it('freezes step execution during hitstop and resumes afterward', () => {
    const clock = new FixedStepClock({ hz: 100, maxSubSteps: 10 });
    let steps = 0;

    clock.advance(0.02, () => {
      steps += 1;
      clock.triggerHitstop(0.05);
    });
    expect(steps).toBe(1);
    expect(clock.hitstopRemainingSec).toBeCloseTo(0.05, 8);

    // 0.03s consumed entirely by hitstop -> 0 steps
    const frozenSteps = clock.advance(0.03, () => {
      steps += 1;
    });
    expect(frozenSteps).toBe(0);
    expect(clock.hitstopRemainingSec).toBeCloseTo(0.02, 8);

    // 0.04s clears remaining 0.02s hitstop and runs 2 steps of 0.01s
    const resumedSteps = clock.advance(0.04, () => {
      steps += 1;
    });
    expect(resumedSteps).toBe(2);
    expect(steps).toBe(3);
  });
});
