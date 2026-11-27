import { describe, expect, it } from 'vitest';
import classicEscape from '../scenarios/classic-escape.json';
import eliminationRing from '../scenarios/elimination-ring.json';
import quadRace from '../scenarios/quad-race.json';
import splitChaos from '../scenarios/split-chaos.json';
import { RingEscapeEngine, type ScenarioConfig } from '../src/sim';

describe('ring-escape seed determinism', () => {
  const presets = [classicEscape, splitChaos, quadRace, eliminationRing] as ScenarioConfig[];

  for (const preset of presets) {
    it(`produces identical SimState and EventLedger for ${preset.id} with the same seed`, () => {
      const a = new RingEscapeEngine(preset);
      const b = new RingEscapeEngine(preset);

      a.stepTicks(360);
      b.stepTicks(360);

      expect(a.getState()).toEqual(b.getState());
      expect(a.allEvents()).toEqual(b.allEvents());
    });
  }

  it('produces distinct outcomes for different seeds', () => {
    const s1 = { ...(classicEscape as ScenarioConfig), seed: 1001 };
    const s2 = { ...(classicEscape as ScenarioConfig), seed: 9009 };

    const e1 = new RingEscapeEngine(s1);
    const e2 = new RingEscapeEngine(s2);

    e1.stepTicks(240);
    e2.stepTicks(240);

    expect(e1.getState().balls[0]!.x).not.toBeCloseTo(e2.getState().balls[0]!.x, 3);
  });

  it('produces identical state via step(dt) and stepTicks(n) over exact fixed-step multiples', () => {
    const a = new RingEscapeEngine(quadRace as ScenarioConfig);
    const b = new RingEscapeEngine(quadRace as ScenarioConfig);

    a.stepTicks(240);
    for (let i = 0; i < 120; i += 1) {
      b.step(2 / 120);
    }

    expect(a.getState().tick).toBe(240);
    expect(b.getState().tick).toBe(240);
    expect(a.getState()).toEqual(b.getState());
  });
});
