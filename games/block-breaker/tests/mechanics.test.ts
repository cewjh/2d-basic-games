import { createRng } from '@games/core';
import { describe, expect, it } from 'vitest';
import classic1v1 from '../scenarios/1v1-classic.json';
import fusionClash from '../scenarios/fusion-clash.json';
import quadRace4 from '../scenarios/quad-race-4.json';
import sharedPitChaos from '../scenarios/shared-pit-chaos.json';
import {
  BlockBreakerEngine,
  cloneScenario,
  MAX_BALL_DAMAGE,
  resolveFusionName,
  stepBallSubstepped,
  type BallAbilityId,
  type BallEntity,
  type BlockEntity,
  type ScenarioConfig
} from '../src/sim';

function makeTestScenario(
  primaryA: BallAbilityId,
  primaryB: BallAbilityId,
  overrides: Partial<ScenarioConfig> = {}
): ScenarioConfig {
  const base = cloneScenario(classic1v1 as ScenarioConfig);
  base.id = 'test-scenario';
  base.racers = [
    {
      id: 'racer-a',
      label: 'Racer A',
      color: '#EF4444',
      primaryAbility: primaryA,
      radius: 22
    },
    {
      id: 'racer-b',
      label: 'Racer B',
      color: '#3B82F6',
      primaryAbility: primaryB,
      radius: 22
    }
  ];
  return { ...base, ...overrides };
}

function makeDummyBall(overrides: Partial<BallEntity> = {}): BallEntity {
  return {
    id: 'test-ball',
    racerId: 'racer-a',
    laneIndex: 0,
    label: 'Test',
    color: '#EF4444',
    hpDisplay: 'center',
    primaryAbility: 'speedy',
    x: 200,
    y: 100,
    vx: 0,
    vy: 3500,
    radius: 18,
    baseDamage: 1,
    damageMultiplier: 1,
    bounces: 0,
    blockHits: 0,
    fibPrev: 1,
    fibCurr: 1,
    duplicateTimer: 6.5,
    bombTimer: 2.6,
    stickyTimer: 0,
    stickyTargetBlockId: null,
    stickyTickAccum: 0,
    stickyLevel: 0,
    laserAngle: 0,
    laserTimer: 0.7,
    laserInterval: 0.7,
    ...overrides
  };
}

describe('block-breaker abilities, fusion, anti-tunneling, and layouts', () => {
  it('resolves exact Fusion portmanteau names', () => {
    expect(resolveFusionName('speedy', 'slammy')).toBe('Speedyslam');
    expect(resolveFusionName('slammy', 'speedy')).toBe('Speedyslam');
    expect(resolveFusionName('duplicator', 'splodey')).toBe('Duplisplode');
    expect(resolveFusionName('speedy', 'fibonacci')).toBe('Speedonacci');
    expect(resolveFusionName('duplicator', 'lazer')).toBe('Duplilazer');
    expect(resolveFusionName('sticky', 'slammy')).toBe('Stickyslam');
    expect(resolveFusionName('grower', 'speedy')).toBe('Speedygrow');
    expect(resolveFusionName('lazer', 'fibonacci')).toBe('Lazernacci');
  });

  it('speedy accelerates on bounces up to maxBallSpeed cap', () => {
    const scenario = makeTestScenario('speedy', 'slammy');
    scenario.course.maxBallSpeed = 1200;
    const engine = new BlockBreakerEngine(scenario);
    const initialSpeed = Math.hypot(
      engine.getState().lanes[0]!.balls[0]!.vx,
      engine.getState().lanes[0]!.balls[0]!.vy
    );

    engine.stepTicks(360);
    const ball = engine.getState().lanes[0]!.balls[0]!;
    const speedAfter = Math.hypot(ball.vx, ball.vy);
    expect(ball.bounces).toBeGreaterThan(2);
    expect(speedAfter).toBeGreaterThan(initialSpeed);
    expect(speedAfter).toBeLessThanOrEqual(1200.5);
  });

  it('grower expands radius and baseDamage per bounce up to cap', () => {
    const scenario = makeTestScenario('grower', 'slammy');
    const engine = new BlockBreakerEngine(scenario);
    const startRadius = engine.getState().lanes[0]!.balls[0]!.radius;
    const startDmg = engine.getState().lanes[0]!.balls[0]!.baseDamage;

    engine.stepTicks(480);
    const ball = engine.getState().lanes[0]!.balls[0]!;
    expect(ball.radius).toBeGreaterThan(startRadius);
    expect(ball.radius).toBeLessThanOrEqual(72);
    expect(ball.baseDamage).toBeGreaterThan(startDmg);
  });

  it('duplicator clones up to maxBallsPerLane and converts overflow into damageMultiplier', () => {
    const scenario = makeTestScenario('duplicator', 'slammy');
    scenario.course.maxBallsPerLane = 8;
    scenario.course.layers = [
      { rows: 6, hp: 2000, kind: 'armored', color: '#94A3B8', pattern: 'solid' }
    ];
    const engine = new BlockBreakerEngine(scenario);

    // Run 30 seconds (enough for 4 doubling waves: 1 -> 2 -> 4 -> 8 -> overflow!)
    engine.stepTicks(120 * 30);

    const lane = engine.getState().lanes[0]!;
    expect(lane.balls.length).toBeLessThanOrEqual(8);
    expect(lane.balls.length).toBe(8);

    const overflowEvents = engine.allEvents().filter((e) => e.payload.type === 'swarm_overflow');
    expect(overflowEvents.length).toBeGreaterThanOrEqual(1);
    expect(lane.balls[0]!.damageMultiplier).toBeGreaterThan(1);
  });

  it('slammy increases permanent damage per bounce', () => {
    const scenario = makeTestScenario('slammy', 'speedy');
    const engine = new BlockBreakerEngine(scenario);
    engine.stepTicks(420);
    const slammyBall = engine.getState().lanes[0]!.balls[0]!;
    expect(slammyBall.bounces).toBeGreaterThan(3);
    expect(slammyBall.baseDamage).toBeGreaterThan(3);
  });

  it('splodey drops bombs that detonate for AoE block damage', () => {
    const scenario = makeTestScenario('splodey', 'slammy');
    const engine = new BlockBreakerEngine(scenario);
    engine.stepTicks(120 * 6);

    const events = engine.allEvents();
    const drops = events.filter((e) => e.payload.type === 'bomb_drop');
    const explodes = events.filter((e) => e.payload.type === 'bomb_explode');
    expect(drops.length).toBeGreaterThanOrEqual(2);
    expect(explodes.length).toBeGreaterThanOrEqual(1);
  });

  it('sticky attaches to tough blocks, ticks 10/s DoT, and detaches immediately when block breaks', () => {
    const scenario = makeTestScenario('sticky', 'slammy');
    scenario.course.layers = [
      { rows: 1, hp: 5, kind: 'normal', color: '#38BDF8', pattern: 'solid' },
      { rows: 2, hp: 300, kind: 'armored', color: '#94A3B8', pattern: 'solid' }
    ];
    const engine = new BlockBreakerEngine(scenario);
    engine.stepTicks(120 * 8);

    const events = engine.allEvents();
    const attaches = events.filter((e) => e.payload.type === 'sticky_attach');
    const ticks = events.filter((e) => e.payload.type === 'sticky_tick');
    expect(attaches.length).toBeGreaterThanOrEqual(1);
    expect(ticks.length).toBeGreaterThanOrEqual(1);

    // Ensure sticky ball is not frozen indefinitely on a broken block
    const lane = engine.getState().lanes[0]!;
    const stickyBall = lane.balls[0]!;
    if (stickyBall.stickyTargetBlockId) {
      const target = lane.blocks.find((b) => b.id === stickyBall.stickyTargetBlockId);
      expect(target?.alive).toBe(true);
    }
  });

  it('lazer rotates continuously, raycasts blocks, and accelerates fire interval', () => {
    const scenario = makeTestScenario('lazer', 'slammy');
    scenario.course.layers = [
      { rows: 4, hp: 500, kind: 'armored', color: '#94A3B8', pattern: 'solid' }
    ];
    const engine = new BlockBreakerEngine(scenario);
    const startInterval = engine.getState().lanes[0]!.balls[0]!.laserInterval;
    const startAngle = engine.getState().lanes[0]!.balls[0]!.laserAngle;

    engine.stepTicks(120 * 8);
    const ball = engine.getState().lanes[0]!.balls[0]!;
    expect(ball.laserAngle).toBeGreaterThan(startAngle + 5);
    expect(ball.laserInterval).toBeLessThan(startInterval);

    const laserHits = engine.allEvents().filter((e) => e.payload.type === 'laser_hit');
    expect(laserHits.length).toBeGreaterThanOrEqual(5);
  });

  it('fibonacci follows 1,1,2,3,5,8,13 progression and caps cleanly at MAX_BALL_DAMAGE', () => {
    const scenario = makeTestScenario('fibonacci', 'slammy');
    scenario.course.layers = [
      { rows: 8, hp: 50_000_000, kind: 'armored', color: '#94A3B8', pattern: 'solid' }
    ];
    const engine = new BlockBreakerEngine(scenario);
    engine.stepTicks(120 * 20);

    const hitDamages = engine
      .allEvents()
      .filter((e) => e.payload.type === 'block_hit' && e.payload.racerId === 'racer-a')
      .map((e) => (e.payload.type === 'block_hit' ? e.payload.damage : 0));

    expect(hitDamages.length).toBeGreaterThan(10);
    // Exact Fibonacci progression: 1, 1, 2, 3, 5, 8, 13...
    expect(hitDamages[0]).toBe(1);
    expect(hitDamages[1]).toBe(1);
    expect(hitDamages[2]).toBe(2);
    expect(hitDamages[3]).toBe(3);
    expect(hitDamages[4]).toBe(5);
    expect(hitDamages[5]).toBe(8);
    expect(hitDamages[6]).toBe(13);

    for (const dmg of hitDamages) {
      expect(Number.isFinite(dmg)).toBe(true);
      expect(dmg).toBeLessThanOrEqual(MAX_BALL_DAMAGE);
    }
  });

  it('fusion runs both ability rules simultaneously with balanced coefficients', () => {
    const scenario = makeTestScenario('speedy', 'slammy');
    scenario.racers[0] = {
      id: 'fusion-a',
      label: 'Speedyslam',
      color: '#EF4444',
      primaryAbility: 'speedy',
      secondaryAbility: 'slammy',
      radius: 22
    };
    scenario.course.layers = [
      { rows: 6, hp: 200, kind: 'normal', color: '#38BDF8', pattern: 'solid' }
    ];
    const engine = new BlockBreakerEngine(scenario);
    const startSpeed = Math.hypot(
      engine.getState().lanes[0]!.balls[0]!.vx,
      engine.getState().lanes[0]!.balls[0]!.vy
    );
    const startDmg = engine.getState().lanes[0]!.balls[0]!.baseDamage;

    engine.stepTicks(120 * 4);
    const ball = engine.getState().lanes[0]!.balls[0]!;
    expect(ball.bounces).toBeGreaterThan(2);
    expect(Math.hypot(ball.vx, ball.vy)).toBeGreaterThan(startSpeed);
    expect(ball.baseDamage).toBeGreaterThan(startDmg);
  });

  it('prevents tunneling at 3500 px/s against thin 18px bricks and brick corners', () => {
    const rng = createRng(42);
    const bounds = { worldWidth: 400, worldHeight: 800 };

    // Thin brick test: 18px tall brick at y=160
    const thinBrick: BlockEntity = {
      id: 'thin-1',
      laneIndex: 0,
      layerIndex: 0,
      x: 120,
      y: 160,
      width: 160,
      height: 18,
      hp: 999,
      maxHp: 999,
      kind: 'normal',
      color: '#38BDF8',
      alive: true
    };
    const fastBall = makeDummyBall({ x: 200, y: 125, vx: 0, vy: 3500, radius: 14 });
    const res1 = stepBallSubstepped(fastBall, bounds, [thinBrick], 1 / 120, 880, 4000, rng);
    expect(res1.blockHits.length).toBeGreaterThanOrEqual(1);
    expect(fastBall.y).toBeLessThan(thinBrick.y);
    expect(fastBall.vy).toBeLessThan(0);

    // Corner impact test at 3500 px/s
    const cornerBrick: BlockEntity = {
      id: 'corner-1',
      laneIndex: 0,
      layerIndex: 0,
      x: 180,
      y: 220,
      width: 80,
      height: 34,
      hp: 999,
      maxHp: 999,
      kind: 'normal',
      color: '#22C55E',
      alive: true
    };
    const cornerBall = makeDummyBall({ x: 165, y: 196, vx: 2475, vy: 2475, radius: 16 });
    const res2 = stepBallSubstepped(cornerBall, bounds, [cornerBrick], 1 / 120, 880, 4000, rng);
    expect(res2.blockHits.length).toBeGreaterThanOrEqual(1);
  });

  it('deflects balls laterally off diagonal ramp blocks while damaging them', () => {
    const rng = createRng(101);
    const bounds = { worldWidth: 400, worldHeight: 800 };
    const ramp: BlockEntity = {
      id: 'ramp-1',
      laneIndex: 0,
      layerIndex: 0,
      x: 140,
      y: 200,
      width: 120,
      height: 40,
      hp: 100,
      maxHp: 100,
      kind: 'ramp',
      color: '#06B6D4',
      orientation: 'left',
      alive: true
    };
    const ball = makeDummyBall({ x: 200, y: 196, vx: 0, vy: 900, radius: 18 });
    let hitCount = 0;
    for (let i = 0; i < 4; i += 1) {
      const res = stepBallSubstepped(ball, bounds, [ramp], 1 / 120, 880, 2400, rng);
      hitCount += res.blockHits.length;
    }
    expect(hitCount).toBeGreaterThanOrEqual(1);
    expect(ball.vx).toBeGreaterThan(50);
  });

  it('finishes all 4 built-in presets cleanly within maxDurationSec without hangs or NaN', () => {
    const presets: ScenarioConfig[] = [
      classic1v1 as ScenarioConfig,
      fusionClash as ScenarioConfig,
      quadRace4 as ScenarioConfig,
      sharedPitChaos as ScenarioConfig
    ];

    for (const preset of presets) {
      const engine = new BlockBreakerEngine(preset);
      const maxTicks = (preset.course.maxDurationSec + 2) * 120;
      engine.stepTicks(maxTicks);

      const state = engine.getState();
      expect(state.phase, `${preset.id} should finish`).toBe('finished');
      expect(state.winnerId).toBeTruthy();
      expect(state.summary).not.toBeNull();
      expect(Number.isFinite(state.elapsedSec)).toBe(true);

      for (const lane of state.lanes) {
        for (const ball of lane.balls) {
          expect(Number.isFinite(ball.x)).toBe(true);
          expect(Number.isFinite(ball.y)).toBe(true);
          expect(Number.isFinite(ball.vx)).toBe(true);
          expect(Number.isFinite(ball.vy)).toBe(true);
          expect(Number.isFinite(ball.baseDamage)).toBe(true);
        }
      }
    }
  });

  it('caps duplicator swarm overflow to a single 1.5x boost per wave instead of 1.5^N', () => {
    const scenario = makeTestScenario('duplicator', 'slammy');
    scenario.course.maxBallsPerLane = 8;
    scenario.course.layers = [
      { rows: 6, hp: 50_000, kind: 'armored', color: '#94A3B8', pattern: 'solid' }
    ];
    const engine = new BlockBreakerEngine(scenario);

    let firstOverflowTickEvents = 0;
    const maxTicks = 120 * 35;
    for (let t = 0; t < maxTicks; t += 1) {
      engine.stepFixedTick();
      const tickOverflows = engine
        .drainEvents()
        .filter((e) => e.payload.type === 'swarm_overflow');
      if (tickOverflows.length > 0) {
        firstOverflowTickEvents = tickOverflows.length;
        break;
      }
    }

    const lane = engine.getState().lanes[0]!;
    expect(firstOverflowTickEvents).toBe(1);
    expect(lane.balls.length).toBe(8);
    expect(lane.balls[0]!.damageMultiplier).toBeCloseTo(1.5, 5);
  });

  it('awards simultaneous same-tick photo-finish to the ball deepest past finishY regardless of lane order', () => {
    const scenario = makeTestScenario('speedy', 'speedy');
    scenario.layoutMode = 'lanes-vertical';
    scenario.course.layers = [
      { rows: 1, hp: 100, kind: 'normal', color: '#38BDF8', pattern: 'solid' }
    ];
    const engine = new BlockBreakerEngine(scenario);
    const state = engine.getState();
    const lane0 = state.lanes[0]!;
    const lane1 = state.lanes[1]!;
    const ball0 = lane0.balls[0]!;
    const ball1 = lane1.balls[0]!;

    ball0.y = lane0.finishY - ball0.radius - 2;
    ball0.vx = 0;
    ball0.vy = 400;

    ball1.y = lane1.finishY - ball1.radius - 0.5;
    ball1.vx = 0;
    ball1.vy = 1200;

    engine.stepFixedTick();

    expect(state.phase).toBe('finished');
    expect(state.winnerId).toBe('racer-b');
  });
});
