import { describe, expect, it } from 'vitest';
import { TerritoryBattleEngine, type ScenarioConfig } from '../src/sim';
import { FxSystem, MAX_PARTICLES } from '../src/render/particles';
import {
  computeRoundedShares,
  getContrastInk,
  LeadTracker,
  mixHex,
  PresentationDirector
} from '../src/render/presentation';
import classicScenario from '../scenarios/classic-pong-wars.json';

describe('territory-battle presentation & FX primitives', () => {
  it('computes largest-remainder shares summing cleanly to 100%', () => {
    const two = computeRoundedShares([
      { id: 'a', rawPct: 65.5 },
      { id: 'b', rawPct: 34.5 }
    ]);
    expect(two.a! + two.b!).toBe(100);
    expect(two.a).toBe(66);
    expect(two.b).toBe(34);

    const four = computeRoundedShares([
      { id: 'a', rawPct: 27.6 },
      { id: 'b', rawPct: 26.8 },
      { id: 'c', rawPct: 23.5 },
      { id: 'd', rawPct: 22.1 }
    ]);
    expect(four.a! + four.b! + four.c! + four.d!).toBe(100);

    const thirds = computeRoundedShares([
      { id: 'a', rawPct: 33.33 },
      { id: 'b', rawPct: 33.33 },
      { id: 'c', rawPct: 33.33 }
    ]);
    expect(thirds.a! + thirds.b! + thirds.c!).toBe(100);

    const zeros = computeRoundedShares([
      { id: 'a', rawPct: 0 },
      { id: 'b', rawPct: 0 }
    ]);
    expect(zeros).toEqual({ a: 0, b: 0 });
  });

  it('picks WCAG contrast ink and mixes hex colors accurately', () => {
    expect(getContrastInk('#FACC15')).toBe('#0B1020');
    expect(getContrastInk('#38BDF8')).toBe('#0B1020');
    expect(getContrastInk('#D946EF')).toBe('#0B1020');
    expect(getContrastInk('#0D0E11')).toBe('#F3F4F6');
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
  });

  it('enforces lead-change hysteresis against close-score flickering', () => {
    const tracker = new LeadTracker(1.5, 0.4, 2.5);
    tracker.reset('team-1');

    // Ignores early swap before minStartSec (2.5s)
    const early = tracker.update(1.0, [
      { id: 'team-1', score: 45, label: 'Kızıl', color: '#FF4D2E' },
      { id: 'team-2', score: 55, label: 'Buzul', color: '#38BDF8' }
    ]);
    expect(early.changed).toBe(false);
    expect(tracker.getLeaderId()).toBe('team-2');

    // Ignores tiny <1.5% margin lead
    const noise = tracker.update(4.0, [
      { id: 'team-1', score: 50.6, label: 'Kızıl', color: '#FF4D2E' },
      { id: 'team-2', score: 49.4, label: 'Buzul', color: '#38BDF8' }
    ]);
    expect(noise.changed).toBe(false);
    expect(tracker.getLeaderId()).toBe('team-2');

    // Requires >=0.4s hold for >=1.5% lead
    const startHold = tracker.update(5.0, [
      { id: 'team-1', score: 53.0, label: 'Kızıl', color: '#FF4D2E' },
      { id: 'team-2', score: 47.0, label: 'Buzul', color: '#38BDF8' }
    ]);
    expect(startHold.changed).toBe(false);

    const confirmed = tracker.update(5.45, [
      { id: 'team-1', score: 53.0, label: 'Kızıl', color: '#FF4D2E' },
      { id: 'team-2', score: 47.0, label: 'Buzul', color: '#38BDF8' }
    ]);
    expect(confirmed.changed).toBe(true);
    expect(confirmed.leaderId).toBe('team-1');
    expect(tracker.getLeadChanges()).toBe(1);
  });

  it('manages hit-stop/slow-mo time dilation and bypasses under reducedMotion', () => {
    const engine = new TerritoryBattleEngine(classicScenario as ScenarioConfig);
    const director = new PresentationDirector();
    director.reset(engine.getState(), classicScenario.name);

    director.consumeEvents(
      [
        {
          tick: 100,
          timeSec: 1.0,
          payload: {
            type: 'core_destroyed',
            teamId: 'team-2',
            teamSlot: 2,
            attackerSlot: 1,
            x: 540,
            y: 880,
            color: '#FF4D2E'
          }
        }
      ],
      engine.getState()
    );

    expect(director.computeSimDt(0.016, 1)).toBe(0);
    for (let i = 0; i < 4; i += 1) {
      director.update(0.05, engine.getState());
    }
    const slowDt = director.computeSimDt(0.016, 1);
    expect(slowDt).toBeGreaterThan(0);
    expect(slowDt).toBeLessThan(0.016);

    director.setReducedMotion(true);
    expect(director.computeSimDt(0.016, 1)).toBeCloseTo(0.016, 5);
    expect(director.getCameraTransform().zoom).toBe(1);
  });

  it('caps pooled FX particles and suppresses motion shake under reducedMotion', () => {
    const engine = new TerritoryBattleEngine(classicScenario as ScenarioConfig);
    const fx = new FxSystem();

    for (let i = 0; i < 20; i += 1) {
      fx.consumeEvents(
        [
          {
            tick: i,
            timeSec: i * 0.1,
            payload: {
              type: 'core_destroyed',
              teamId: 'team-2',
              teamSlot: 2,
              attackerSlot: 1,
              x: 540,
              y: 880,
              color: '#FF4D2E'
            }
          }
        ],
        engine.getState()
      );
    }

    expect(fx.getActiveParticleCount()).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(fx.getTrauma()).toBeGreaterThan(0);
    const shake = fx.getShakeOffset();
    expect(Math.hypot(shake.x, shake.y)).toBeGreaterThan(0);

    fx.setReducedMotion(true);
    expect(fx.getShakeOffset()).toEqual({ x: 0, y: 0, rollRad: 0 });
  });
});
