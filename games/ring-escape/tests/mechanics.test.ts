import { createRng } from '@games/core';
import { describe, expect, it } from 'vitest';
import classicEscape from '../scenarios/classic-escape.json';
import eliminationRing from '../scenarios/elimination-ring.json';
import quadRace from '../scenarios/quad-race.json';
import splitChaos from '../scenarios/split-chaos.json';
import {
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  computeGapChord,
  MAX_BALL_RADIUS,
  MIN_INNER_RADIUS,
  normalizeScenario,
  RingEscapeEngine,
  stepBallSubstepped,
  type BallEntity,
  type RingEntity,
  type RingRulesConfig,
  type ScenarioConfig
} from '../src/sim';

function makeRules(overrides: Partial<RingRulesConfig> = {}): RingRulesConfig {
  return {
    ringCount: 3,
    ringThickness: 12,
    gapAngleDeg: 44,
    rotationSpeedDeg: 58,
    rotationPattern: 'alternating',
    shrinkRings: false,
    shrinkRatePxPerSec: 10,
    oppositeGap: false,
    gravity: 480,
    restitution: 1.0,
    ballCollisions: true,
    maxBalls: 24,
    maxBallSpeed: 1850,
    maxDurationSec: 30,
    ...overrides
  };
}

function makeScenario(overrides: Partial<ScenarioConfig> = {}): ScenarioConfig {
  return {
    id: 'test-scenario',
    name: 'Test',
    seed: 20260610,
    mode: 'escape',
    bounceRule: 'classic',
    melodyId: 'pentatonic',
    timbre: 'marimba',
    themeId: 'neon-prism',
    racers: [
      {
        id: 'r1',
        label: 'Top 1',
        color: '#22D3EE',
        radius: 16
      }
    ],
    rules: makeRules(),
    ...overrides
  };
}

describe('ring-escape physics, modes, bounce rules, and invariants', () => {
  it('supports escape mode with ring_break and match_end on outermost exit', () => {
    const scenario = makeScenario({
      mode: 'escape',
      bounceRule: 'classic',
      rules: makeRules({
        ringCount: 2,
        gapAngleDeg: 85,
        rotationSpeedDeg: 95,
        gravity: 300,
        maxDurationSec: 35
      })
    });
    const engine = new RingEscapeEngine(scenario);
    engine.stepTicks(120 * 35);

    const state = engine.getState();
    const events = engine.allEvents().map((e) => e.payload);
    expect(state.phase).toBe('finished');
    expect(state.summary).not.toBeNull();
    expect(events.some((e) => e.type === 'ring_bounce' || e.type === 'lip_bounce')).toBe(true);
    expect(events.some((e) => e.type === 'ring_break')).toBe(true);
    expect(events.some((e) => e.type === 'match_end')).toBe(true);
  });

  it('supports race mode with multiple racers competing for the outer exit', () => {
    const scenario = makeScenario({
      mode: 'race',
      bounceRule: 'classic',
      racers: [
        { id: 'r1', label: 'A', color: '#22D3EE', radius: 16 },
        { id: 'r2', label: 'B', color: '#FF4D2E', radius: 16 },
        { id: 'r3', label: 'C', color: '#FACC15', radius: 16 }
      ],
      rules: makeRules({
        ringCount: 3,
        gapAngleDeg: 65,
        rotationSpeedDeg: 70,
        maxDurationSec: 30
      })
    });
    const engine = new RingEscapeEngine(scenario);
    engine.stepTicks(120 * 30);

    const summary = engine.getSummary();
    expect(summary).not.toBeNull();
    expect(summary!.rankings).toHaveLength(3);
    expect(summary!.winnerId).toBeTruthy();
  });

  it('supports elimination mode keeping rings intact and marking escaped balls eliminated', () => {
    const scenario = makeScenario({
      mode: 'elimination',
      bounceRule: 'turbo',
      racers: [
        { id: 'r1', label: 'A', color: '#22D3EE', radius: 16 },
        { id: 'r2', label: 'B', color: '#FF4D2E', radius: 16 },
        { id: 'r3', label: 'C', color: '#FACC15', radius: 16 },
        { id: 'r4', label: 'D', color: '#A855F7', radius: 16 }
      ],
      rules: makeRules({
        ringCount: 1,
        gapAngleDeg: 55,
        rotationSpeedDeg: 90,
        gravity: 540,
        maxDurationSec: 40
      })
    });
    const engine = new RingEscapeEngine(scenario);
    engine.stepTicks(120 * 40);

    const state = engine.getState();
    const events = engine.allEvents().map((e) => e.payload);
    expect(state.phase).toBe('finished');
    expect(state.rings.every((r) => !r.broken)).toBe(true);
    expect(events.some((e) => e.type === 'ball_eliminated')).toBe(true);
  });

  it('caps grow bounce rule safely below activeGapChord * 0.44 and MAX_BALL_RADIUS', () => {
    const scenario = makeScenario({
      mode: 'escape',
      bounceRule: 'grow',
      racers: [{ id: 'r1', label: 'Grower', color: '#22D3EE', radius: 14 }],
      rules: makeRules({
        ringCount: 4,
        gapAngleDeg: 28,
        rotationSpeedDeg: 45,
        gravity: 500,
        maxDurationSec: 25
      })
    });
    const engine = new RingEscapeEngine(scenario);

    for (let i = 0; i < 120 * 12; i += 1) {
      engine.stepTicks(1);
      const state = engine.getState();
      if (state.phase === 'finished') {
        break;
      }
      const activeRing =
        state.rings.find((r) => !r.broken) ?? state.rings[state.rings.length - 1]!;
      const cap = Math.min(MAX_BALL_RADIUS, computeGapChord(activeRing) * 0.44);
      const ball = state.balls[0]!;
      expect(ball.radius).toBeLessThanOrEqual(cap + 0.01);
    }

    expect(engine.getState().balls[0]!.radius).toBeGreaterThan(14);
  });

  it('boosts speed under turbo bounce rule without exceeding maxBallSpeed', () => {
    const scenario = makeScenario({
      mode: 'elimination',
      bounceRule: 'turbo',
      racers: [
        { id: 'r1', label: 'T1', color: '#22D3EE', radius: 16 },
        { id: 'r2', label: 'T2', color: '#FF4D2E', radius: 16 }
      ],
      rules: makeRules({
        ringCount: 1,
        gapAngleDeg: 18,
        rotationSpeedDeg: 20,
        gravity: 0,
        maxBallSpeed: 1200,
        maxDurationSec: 20
      })
    });
    const engine = new RingEscapeEngine(scenario);
    engine.stepTicks(120 * 8);

    for (const ball of engine.getState().balls) {
      expect(Math.hypot(ball.vx, ball.vy)).toBeLessThanOrEqual(1200.01);
    }
  });

  it('splits balls up to maxBalls and emits swarm_boost on overflow', () => {
    const scenario = makeScenario({
      mode: 'escape',
      bounceRule: 'split',
      rules: makeRules({
        ringCount: 12,
        gapAngleDeg: 85,
        rotationSpeedDeg: 110,
        maxBalls: 4,
        maxDurationSec: 40
      })
    });
    const engine = new RingEscapeEngine(scenario);
    engine.stepTicks(120 * 40);

    const state = engine.getState();
    const events = engine.allEvents().map((e) => e.payload);
    expect(state.balls.filter((b) => b.active).length).toBeLessThanOrEqual(4);
    expect(events.some((e) => e.type === 'ball_split')).toBe(true);
    if (events.filter((e) => e.type === 'ring_break').length >= 4) {
      expect(events.some((e) => e.type === 'swarm_boost')).toBe(true);
    }
  });

  it('resolves rounded gap-lip Circle-Circle endpoint collisions (lip_bounce)', () => {
    const rng = createRng(42);
    const rules = makeRules({
      ringThickness: 16,
      gapAngleDeg: 60,
      rotationSpeedDeg: 0,
      gravity: 0
    });
    const ring: RingEntity = {
      id: 1,
      index: 0,
      radius: 220,
      thickness: 16,
      gapAngle: 0,
      gapWidthRad: Math.PI / 3, // gap endpoints at +30 deg and -30 deg
      oppositeGap: false,
      angularVel: 0,
      broken: false,
      hitFlash: 0
    };
    const capAngle = Math.PI / 6;
    const targetX = ARENA_CENTER_X + ring.radius * Math.cos(capAngle);
    const targetY = ARENA_CENTER_Y + ring.radius * Math.sin(capAngle);

    const ball: BallEntity = {
      id: 1,
      racerId: 'r1',
      label: 'Lip',
      color: '#22D3EE',
      hpDisplay: 'center',
      x: ARENA_CENTER_X + (targetX - ARENA_CENTER_X) * 0.72,
      y: ARENA_CENTER_Y + (targetY - ARENA_CENTER_Y) * 0.72,
      vx: Math.cos(capAngle) * 700,
      vy: Math.sin(capAngle) * 700,
      radius: 16,
      active: true,
      escaped: false,
      eliminated: false,
      ringsCleared: 0,
      bounces: 0,
      hitFlash: 0,
      isClone: false
    };

    const events = [];
    for (let i = 0; i < 30; i += 1) {
      const res = stepBallSubstepped(
        ball,
        [ring],
        1 / 120,
        ARENA_CENTER_X,
        ARENA_CENTER_Y,
        rules,
        rng,
        false
      );
      events.push(...res.events);
    }

    expect(events.some((e) => e.type === 'lip_bounce')).toBe(true);
    expect(Math.hypot(ball.x - ARENA_CENTER_X, ball.y - ARENA_CENTER_Y)).toBeLessThan(ring.radius);
  });

  it('prevents high-speed (2200 px/s) ball tunneling through thin rotating rings', () => {
    const rng = createRng(99);
    const rules = makeRules({
      ringThickness: 8,
      gapAngleDeg: 18,
      rotationSpeedDeg: 120,
      gravity: 0,
      maxBallSpeed: 2400
    });
    const ring: RingEntity = {
      id: 1,
      index: 0,
      radius: 210,
      thickness: 8,
      gapAngle: Math.PI, // Gap faces left (-X), ball fires right (+X)
      gapWidthRad: (18 * Math.PI) / 180,
      oppositeGap: false,
      angularVel: (120 * Math.PI) / 180,
      broken: false,
      hitFlash: 0
    };
    const ball: BallEntity = {
      id: 1,
      racerId: 'r1',
      label: 'Fast',
      color: '#FF4D2E',
      hpDisplay: 'center',
      x: ARENA_CENTER_X + 185,
      y: ARENA_CENTER_Y,
      vx: 2200,
      vy: 40,
      radius: 12,
      active: true,
      escaped: false,
      eliminated: false,
      ringsCleared: 0,
      bounces: 0,
      hitFlash: 0,
      isClone: false
    };

    const out = stepBallSubstepped(
      ball,
      [ring],
      1 / 60,
      ARENA_CENTER_X,
      ARENA_CENTER_Y,
      rules,
      rng,
      true
    );

    expect(out.crossedRingIds).toEqual([]);
    expect(out.events.some((e) => e.type === 'ring_bounce')).toBe(true);
    expect(Math.hypot(ball.x - ARENA_CENTER_X, ball.y - ARENA_CENTER_Y)).toBeLessThan(ring.radius);
    expect(ball.vx).toBeLessThan(0);
  });

  it('supports oppositeGap exit at gapAngle + PI and respects shrinkRings inner floor', () => {
    const rng = createRng(7);
    const rules = makeRules({
      ringThickness: 12,
      gapAngleDeg: 45,
      oppositeGap: true,
      shrinkRings: true,
      shrinkRatePxPerSec: 30,
      gravity: 0
    });
    const ring: RingEntity = {
      id: 1,
      index: 0,
      radius: 150,
      thickness: 12,
      gapAngle: 0, // Primary gap at +X, opposite gap at -X
      gapWidthRad: Math.PI / 4,
      oppositeGap: true,
      angularVel: 0,
      broken: false,
      hitFlash: 0
    };
    const ball: BallEntity = {
      id: 1,
      racerId: 'r1',
      label: 'Opp',
      color: '#22D3EE',
      hpDisplay: 'center',
      x: ARENA_CENTER_X - 110,
      y: ARENA_CENTER_Y,
      vx: -900,
      vy: 0,
      radius: 14,
      active: true,
      escaped: false,
      eliminated: false,
      ringsCleared: 0,
      bounces: 0,
      hitFlash: 0,
      isClone: false
    };

    let crossed = false;
    for (let i = 0; i < 20; i += 1) {
      const res = stepBallSubstepped(
        ball,
        [ring],
        1 / 120,
        ARENA_CENTER_X,
        ARENA_CENTER_Y,
        rules,
        rng,
        true
      );
      if (res.crossedRingIds.includes(1)) {
        crossed = true;
        break;
      }
    }

    expect(crossed).toBe(true);

    // Verify shrinkRings never drops below MIN_INNER_RADIUS
    const shrinkScenario = makeScenario({
      mode: 'elimination',
      racers: [
        { id: 'r1', label: 'A', color: '#22D3EE' },
        { id: 'r2', label: 'B', color: '#FF4D2E' }
      ],
      rules: makeRules({
        ringCount: 2,
        gapAngleDeg: 18,
        shrinkRings: true,
        shrinkRatePxPerSec: 30,
        maxDurationSec: 20
      })
    });
    const engine = new RingEscapeEngine(shrinkScenario);
    engine.stepTicks(120 * 15);
    for (const r of engine.getState().rings) {
      expect(r.radius).toBeGreaterThanOrEqual(MIN_INNER_RADIUS);
    }
  });

  it('normalizes and finishes all 4 built-in presets cleanly within maxDurationSec without NaN', () => {
    const presets = [classicEscape, splitChaos, quadRace, eliminationRing];
    for (const raw of presets) {
      const normalized = normalizeScenario(raw);
      expect(normalized.ok).toBe(true);
      if (!normalized.ok) continue;

      const engine = new RingEscapeEngine(normalized.scenario);
      const maxTicks = normalized.scenario.rules.maxDurationSec * 120 + 120;
      engine.stepTicks(maxTicks);

      const state = engine.getState();
      expect(state.phase).toBe('finished');
      expect(state.summary).not.toBeNull();
      expect(Number.isFinite(state.elapsedSec)).toBe(true);
      for (const b of state.balls) {
        expect(Number.isFinite(b.x)).toBe(true);
        expect(Number.isFinite(b.y)).toBe(true);
        expect(Number.isFinite(b.vx)).toBe(true);
        expect(Number.isFinite(b.vy)).toBe(true);
      }
    }
  });

  it('advances tick, elapsedSec, and EventLedger timestamps via stepTicks', () => {
    const scenario = makeScenario({
      mode: 'escape',
      bounceRule: 'classic',
      rules: makeRules({
        ringCount: 2,
        gapAngleDeg: 36,
        rotationSpeedDeg: 60,
        gravity: 500,
        maxDurationSec: 30
      })
    });
    const engine = new RingEscapeEngine(scenario);
    engine.stepTicks(60);

    const state = engine.getState();
    const events = engine.allEvents();
    expect(state.tick).toBe(60);
    expect(state.elapsedSec).toBeCloseTo(0.5, 5);
    expect(events.length).toBeGreaterThan(0);
    for (const ev of events) {
      expect(ev.tick).toBeGreaterThan(0);
      expect(ev.timeSec).toBeGreaterThan(0);
    }
  });

  it('registers outward escape (crossedRingIds) even when grazing a gap lip cap outward', () => {
    const rng = createRng(17);
    const rules = makeRules({
      ringThickness: 16,
      gapAngleDeg: 60,
      rotationSpeedDeg: 0,
      gravity: 0
    });
    const ring: RingEntity = {
      id: 1,
      index: 0,
      radius: 220,
      thickness: 16,
      gapAngle: 0,
      gapWidthRad: Math.PI / 3, // gap spans -30 deg to +30 deg
      oppositeGap: false,
      angularVel: 0,
      broken: false,
      hitFlash: 0
    };
    const capAngle = Math.PI / 6; // +30 deg lip
    const h = ring.thickness * 0.5; // 8
    const capX = ARENA_CENTER_X + ring.radius * Math.cos(capAngle);
    const capY = ARENA_CENTER_Y + ring.radius * Math.sin(capAngle);

    // Position ball slightly inside gap & overlapping lip cap outward-side while moving outward across outerEdge (228)
    const startAngle = 0.44; // ~25.2 deg, strictly inside gap (< 30 deg)
    const startDist = 226.5; // prevDist < outerEdge (228)
    const ball: BallEntity = {
      id: 1,
      racerId: 'r1',
      label: 'Graze',
      color: '#22D3EE',
      hpDisplay: 'center',
      x: ARENA_CENTER_X + startDist * Math.cos(startAngle),
      y: ARENA_CENTER_Y + startDist * Math.sin(startAngle),
      vx: Math.cos(startAngle) * 480,
      vy: Math.sin(startAngle) * 480,
      radius: 16,
      active: true,
      escaped: false,
      eliminated: false,
      ringsCleared: 0,
      bounces: 0,
      hitFlash: 0,
      isClone: false
    };

    // Confirm initial setup actually overlaps the cap while moving away from it (vn >= 0)
    expect(Math.hypot(ball.x - capX, ball.y - capY)).toBeLessThan(ball.radius + h);

    const out = stepBallSubstepped(
      ball,
      [ring],
      1 / 120,
      ARENA_CENTER_X,
      ARENA_CENTER_Y,
      rules,
      rng,
      false
    );

    expect(out.crossedRingIds).toContain(ring.id);
  });

  it('keeps grow ball radius within shrinking gap chord cap to prevent jams', () => {
    const scenario = makeScenario({
      mode: 'escape',
      bounceRule: 'grow',
      racers: [{ id: 'r1', label: 'GrowShrink', color: '#22D3EE', radius: 12 }],
      rules: makeRules({
        ringCount: 3,
        gapAngleDeg: 28,
        rotationSpeedDeg: 45,
        shrinkRings: true,
        shrinkRatePxPerSec: 25,
        gravity: 520,
        maxDurationSec: 25
      })
    });
    const engine = new RingEscapeEngine(scenario);

    for (let i = 0; i < 120 * 10; i += 1) {
      engine.stepTicks(1);
      const state = engine.getState();
      if (state.phase === 'finished') {
        break;
      }
      const activeRing =
        state.rings.find((r) => !r.broken) ?? state.rings[state.rings.length - 1]!;
      const cap = Math.max(12, Math.min(MAX_BALL_RADIUS, computeGapChord(activeRing) * 0.44));
      for (const ball of state.balls) {
        if (ball.active) {
          expect(ball.radius).toBeLessThanOrEqual(cap + 0.02);
        }
      }
    }
  });
});
