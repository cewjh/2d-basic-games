import { describe, expect, it } from 'vitest';
import classic1v1 from '../scenarios/1v1-classic.json';
import battleRoyale8 from '../scenarios/battle-royale-8.json';
import bossRaid from '../scenarios/boss-raid.json';
import teamfight2v2 from '../scenarios/teamfight-2v2.json';
import {
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  COUNTDOWN_DURATION_SEC,
  HIT_IFRAME_SEC,
  INTRO_WHEEL_DURATION_SEC,
  MAX_REFLECT_COUNT,
  SIM_HZ,
  WeaponBallEngine,
  type ScenarioConfig,
  type WeaponId
} from '../src/sim';

function makeCustomScenario(
  id: string,
  fighters: ScenarioConfig['fighters'],
  overrides: Partial<ScenarioConfig> = {}
): ScenarioConfig {
  return {
    id,
    name: id,
    description: id,
    mode: '1v1',
    seed: 1234,
    weaponMode: 'fixed',
    introWheel: false,
    maxDurationSec: 45,
    arena: {
      initialSize: 920,
      minSize: 380,
      gravityEnabled: false,
      shrinkArena: false,
      shrinkRate: 0,
      ...(overrides.arena ?? {})
    },
    fighters,
    ...overrides
  };
}

function advanceToFighting(engine: WeaponBallEngine): void {
  const maxWait = Math.ceil((INTRO_WHEEL_DURATION_SEC + COUNTDOWN_DURATION_SEC + 0.5) * SIM_HZ);
  for (let i = 0; i < maxWait; i += 1) {
    if (engine.getState().phase === 'fighting') {
      return;
    }
    engine.stepFixedTick();
  }
}

describe('weapon-ball combat mechanics & invariants', () => {
  it('triggers parry, reverses spin directions, and sets hitstop', () => {
    const scenario = makeCustomScenario('parry-test', [
      { id: 'a', label: 'A', weaponId: 'sword', maxHp: 200, color: '#FF6464', team: 'A' },
      { id: 'b', label: 'B', weaponId: 'sword', maxHp: 200, color: '#22C55E', team: 'B' }
    ]);
    const engine = new WeaponBallEngine(scenario);
    advanceToFighting(engine);

    const state = engine.getState();
    const a = state.fighters[0]!;
    const b = state.fighters[1]!;
    a.x = ARENA_CENTER_X - 95;
    a.y = ARENA_CENTER_Y;
    a.vx = 320;
    a.vy = 0;
    a.weaponAngle = 0;
    a.prevWeaponAngle = 0;
    a.spinDir = 1;

    b.x = ARENA_CENTER_X + 95;
    b.y = ARENA_CENTER_Y;
    b.vx = -320;
    b.vy = 0;
    b.weaponAngle = Math.PI;
    b.prevWeaponAngle = Math.PI;
    b.spinDir = -1;

    let parryHitstopObserved = false;
    for (let i = 0; i < 60; i += 1) {
      engine.stepFixedTick();
      const events = engine.drainEvents();
      if (events.some((e) => e.payload.type === 'parry')) {
        expect(engine.getState().hitstopRemainingSec).toBeGreaterThan(0);
        parryHitstopObserved = true;
        break;
      }
    }

    expect(parryHitstopObserved).toBe(true);
    expect(a.stats.parries + b.stats.parries).toBeGreaterThanOrEqual(2);
  });

  it('enforces 160ms pair i-frame cooldown between consecutive hits', () => {
    const scenario = makeCustomScenario(
      'iframe-test',
      [
        { id: 'dagger', label: 'Dagger', weaponId: 'dagger', maxHp: 300, color: '#22C55E', team: 'A' },
        { id: 'dummy', label: 'Dummy', weaponId: 'unarmed', maxHp: 300, color: '#CBD5E1', team: 'B' }
      ],
      {
        arena: {
          initialSize: 420,
          minSize: 380,
          gravityEnabled: false,
          shrinkArena: false,
          shrinkRate: 0
        }
      }
    );
    const engine = new WeaponBallEngine(scenario);
    advanceToFighting(engine);

    for (let i = 0; i < SIM_HZ * 15; i += 1) {
      if (engine.getState().phase === 'finished') {
        break;
      }
      engine.stepFixedTick();
    }

    const hitTimes = engine
      .getAllEvents()
      .filter((e) => e.payload.type === 'hit' && e.payload.attackerId === 'dagger')
      .map((e) => e.timeSec);

    expect(hitTimes.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < hitTimes.length; i += 1) {
      expect(hitTimes[i]! - hitTimes[i - 1]!).toBeGreaterThanOrEqual(HIT_IFRAME_SEC - 1e-6);
    }
  });

  it('scales melee/ranged/contact weapons accurately across all 8 types', () => {
    const verifyScaling = (weaponId: WeaponId) => {
      const scenario = makeCustomScenario(`scale-${weaponId}`, [
        { id: 'hero', label: weaponId, weaponId, maxHp: 400, color: '#FF6464', team: 'hero' },
        { id: 'target', label: 'Target', weaponId: 'unarmed', maxHp: 400, color: '#CBD5E1', team: 'target' }
      ]);
      const engine = new WeaponBallEngine(scenario);
      for (let i = 0; i < SIM_HZ * 20; i += 1) {
        if (engine.getState().phase === 'finished') {
          break;
        }
        engine.stepFixedTick();
      }
      const hero = engine.getState().fighters[0]!;
      return { engine, hero, events: engine.getAllEvents() };
    };

    // Sword: +1 damage / hit
    const swordRun = verifyScaling('sword');
    expect(swordRun.hero.scaling.damageBonus).toBeGreaterThanOrEqual(1);

    // Dagger: +1.8 spin / hit
    const daggerRun = verifyScaling('dagger');
    expect(daggerRun.hero.scaling.spinBonus).toBeGreaterThanOrEqual(1.8);

    // Spear: +0.5 dmg & +8px reach / hit
    const spearRun = verifyScaling('spear');
    expect(spearRun.hero.scaling.damageBonus).toBeGreaterThanOrEqual(0.5);
    expect(spearRun.hero.scaling.reachBonus).toBeGreaterThanOrEqual(8);

    // Scythe: applies poison stacks and emits poison_tick
    const scytheRun = verifyScaling('scythe');
    expect(scytheRun.hero.scaling.poisonStackBonus).toBeGreaterThanOrEqual(1);
    expect(scytheRun.events.some((e) => e.payload.type === 'poison_tick')).toBe(true);

    // Bow: fires arrows and scales volley
    const bowRun = verifyScaling('bow');
    expect(bowRun.events.some((e) => e.payload.type === 'projectile_fire' && e.payload.kind === 'arrow')).toBe(true);
    expect(bowRun.hero.scaling.volleyBonus).toBeGreaterThanOrEqual(1);

    // Staff: fires fireballs, explodes, scales blast radius & damage
    const staffRun = verifyScaling('staff');
    expect(staffRun.events.some((e) => e.payload.type === 'explosion')).toBe(true);
    expect(staffRun.hero.scaling.blastRadiusBonus).toBeGreaterThanOrEqual(10);

    // Unarmed: scales maxSpeedBonus & damageCapBonus on contact hit
    const unarmedRun = verifyScaling('unarmed');
    expect(unarmedRun.hero.scaling.maxSpeedBonus).toBeGreaterThanOrEqual(45);
    expect(unarmedRun.hero.scaling.damageCapBonus).toBeGreaterThanOrEqual(0.5);
  });

  it('shield reflects melee & projectiles, blocks attacker scaling, grows arc, and caps reflections at 4', () => {
    // 1) Melee vs Shield reflection & scaling block
    const meleeVsShield = makeCustomScenario('shield-melee', [
      { id: 'shielder', label: 'Shield', weaponId: 'shield', maxHp: 300, color: '#D97706', team: 'A' },
      { id: 'attacker', label: 'Sword', weaponId: 'sword', maxHp: 300, color: '#FF6464', team: 'B' }
    ]);
    const engine1 = new WeaponBallEngine(meleeVsShield);
    advanceToFighting(engine1);
    const [shielder, attacker] = engine1.getState().fighters;
    shielder!.x = ARENA_CENTER_X - 75;
    shielder!.y = ARENA_CENTER_Y;
    shielder!.vx = 220;
    shielder!.vy = 0;
    shielder!.weaponAngle = 0;

    attacker!.x = ARENA_CENTER_X + 75;
    attacker!.y = ARENA_CENTER_Y;
    attacker!.vx = -220;
    attacker!.vy = 0;
    attacker!.weaponAngle = Math.PI;

    let reflectedMelee = false;
    for (let i = 0; i < SIM_HZ * 2; i += 1) {
      engine1.stepFixedTick();
      const ev = engine1.drainEvents();
      if (ev.some((e) => e.payload.type === 'hit' && e.payload.reflected === true)) {
        reflectedMelee = true;
        break;
      }
    }
    expect(reflectedMelee).toBe(true);
    expect(attacker!.scaling.scaleCount).toBe(0);

    // 2) Projectile bounce cap <= MAX_REFLECT_COUNT between two shields
    const dualShield = makeCustomScenario('dual-shield', [
      { id: 's1', label: 'S1', weaponId: 'shield', maxHp: 400, color: '#D97706', team: 'A' },
      { id: 's2', label: 'S2', weaponId: 'shield', maxHp: 400, color: '#D97706', team: 'B' }
    ]);
    const engine2 = new WeaponBallEngine(dualShield);
    advanceToFighting(engine2);
    const state2 = engine2.getState();
    const s1 = state2.fighters[0]!;
    const s2 = state2.fighters[1]!;
    s1.x = ARENA_CENTER_X - 110;
    s1.y = ARENA_CENTER_Y;
    s1.vx = 0;
    s1.vy = 0;
    s1.weaponAngle = 0;
    s2.x = ARENA_CENTER_X + 110;
    s2.y = ARENA_CENTER_Y;
    s2.vx = 0;
    s2.vy = 0;
    s2.weaponAngle = Math.PI;

    state2.projectiles.push({
      id: 'test-arrow',
      kind: 'arrow',
      ownerId: 's1',
      team: 'A',
      color: '#EAB308',
      x: ARENA_CENTER_X,
      y: ARENA_CENTER_Y,
      prevX: ARENA_CENTER_X,
      prevY: ARENA_CENTER_Y,
      vx: 760,
      vy: 0,
      radius: 8,
      damage: 2,
      blastRadius: 0,
      reflectedCount: 0,
      ageSec: 0
    });

    for (let i = 0; i < SIM_HZ * 3; i += 1) {
      // Keep shields facing inward for this reflection-cap test
      s1.vx = 0;
      s1.vy = 0;
      s1.weaponAngle = 0;
      s2.vx = 0;
      s2.vy = 0;
      s2.weaponAngle = Math.PI;
      engine2.stepFixedTick();
      if (state2.projectiles.length === 0) {
        break;
      }
    }

    const reflectEvents = engine2
      .getAllEvents()
      .filter((e) => e.payload.type === 'projectile_reflect');
    expect(reflectEvents.length).toBe(MAX_REFLECT_COUNT);
    expect(state2.projectiles.length).toBe(0);

    // 3) Shield body-touch scaling grows arcWidthBonus
    const shieldTouch = makeCustomScenario('shield-touch', [
      { id: 'sh', label: 'Shield', weaponId: 'shield', maxHp: 300, color: '#D97706', team: 'A' },
      { id: 'un', label: 'Unarmed', weaponId: 'unarmed', maxHp: 300, color: '#CBD5E1', team: 'B' }
    ]);
    const engine3 = new WeaponBallEngine(shieldTouch);
    for (let i = 0; i < SIM_HZ * 15; i += 1) {
      if (engine3.getState().phase === 'finished') {
        break;
      }
      engine3.stepFixedTick();
    }
    expect(engine3.getState().fighters[0]!.scaling.arcWidthBonus).toBeGreaterThanOrEqual(0.12);
  });

  it('supports pickup mode spawning and equipping armed weapons', () => {
    const scenario: ScenarioConfig = {
      ...(classic1v1 as ScenarioConfig),
      id: 'pickup-test',
      weaponMode: 'pickup',
      introWheel: false
    };
    const engine = new WeaponBallEngine(scenario);
    expect(engine.getState().fighters.every((f) => f.weaponId === 'unarmed')).toBe(true);

    for (let i = 0; i < SIM_HZ * 20; i += 1) {
      if (engine.getState().phase === 'finished') {
        break;
      }
      engine.stepFixedTick();
    }

    const events = engine.getAllEvents();
    expect(events.some((e) => e.payload.type === 'pickup_spawn')).toBe(true);
    expect(events.some((e) => e.payload.type === 'pickup')).toBe(true);
    expect(engine.getState().fighters.some((f) => f.weaponId !== 'unarmed')).toBe(true);
  });

  it('runs deterministic 2.5s introWheel phase before countdown and fighting', () => {
    const scenario: ScenarioConfig = {
      ...(classic1v1 as ScenarioConfig),
      id: 'wheel-test',
      introWheel: true
    };
    const engine = new WeaponBallEngine(scenario);
    expect(engine.getState().phase).toBe('intro_wheel');
    expect(engine.getState().introWheel?.active).toBe(true);

    for (let i = 0; i < SIM_HZ * 4; i += 1) {
      engine.stepFixedTick();
    }

    const events = engine.getAllEvents();
    expect(events.some((e) => e.payload.type === 'wheel_tick')).toBe(true);
    expect(events.some((e) => e.payload.type === 'wheel_lock')).toBe(true);
    expect(engine.getState().phase).toBe('fighting');
    expect(engine.getState().fighters.every((f) => f.weaponId !== 'unarmed')).toBe(true);
  });

  it('shrinks arena in battle-royale-8 without dropping below minSize (380px)', () => {
    const scenario = battleRoyale8 as ScenarioConfig;
    const engine = new WeaponBallEngine(scenario);
    const initialSize = engine.getState().arena.size;

    for (let i = 0; i < SIM_HZ * 125; i += 1) {
      if (engine.getState().phase === 'finished') {
        break;
      }
      engine.stepFixedTick();
      expect(engine.getState().arena.size).toBeGreaterThanOrEqual(scenario.arena.minSize);
    }

    expect(engine.getState().arena.size).toBeLessThan(initialSize);
  });

  it('terminates all presets and modes within bounded ticks (no-hang invariant)', () => {
    const scenarios: ScenarioConfig[] = [
      classic1v1 as ScenarioConfig,
      battleRoyale8 as ScenarioConfig,
      teamfight2v2 as ScenarioConfig,
      bossRaid as ScenarioConfig,
      { ...(classic1v1 as ScenarioConfig), id: '1v1-pickup', weaponMode: 'pickup' },
      { ...(classic1v1 as ScenarioConfig), id: '1v1-wheel', introWheel: true }
    ];

    for (const sc of scenarios) {
      const engine = new WeaponBallEngine(sc);
      const maxTicks = SIM_HZ * ((sc.maxDurationSec ?? 120) + 10);
      for (let t = 0; t < maxTicks; t += 1) {
        if (engine.getState().phase === 'finished') {
          break;
        }
        engine.stepFixedTick();
      }
      const state = engine.getState();
      expect(state.phase).toBe('finished');
      expect(state.summary).not.toBeNull();
      expect(Object.keys(state.summary!.statsPerFighter).length).toBe(sc.fighters.length);
    }
  });

  it('detects fast melee sweep across the 0 <-> 2pi angle wrap boundary', () => {
    const scenario = makeCustomScenario('angle-wrap-test', [
      { id: 'dagger', label: 'Dagger', weaponId: 'dagger', maxHp: 200, color: '#22C55E', team: 'A' },
      { id: 'target', label: 'Target', weaponId: 'unarmed', maxHp: 200, color: '#CBD5E1', team: 'B' }
    ]);
    const engine = new WeaponBallEngine(scenario);
    advanceToFighting(engine);

    const state = engine.getState();
    const dagger = state.fighters[0]!;
    const target = state.fighters[1]!;

    dagger.scaling.spinBonus = 22;
    dagger.spinDir = 1;
    dagger.weaponAngle = Math.PI * 2 - 0.12;
    dagger.prevWeaponAngle = dagger.weaponAngle;
    dagger.x = ARENA_CENTER_X - 70;
    dagger.y = ARENA_CENTER_Y;
    dagger.vx = 0;
    dagger.vy = 320;

    target.x = dagger.x + 139;
    target.y = dagger.y;
    target.vx = 0;
    target.vy = 320;

    engine.drainEvents();
    engine.stepFixedTick();

    const hitEvents = engine
      .drainEvents()
      .filter((e) => e.payload.type === 'hit' && e.payload.attackerId === 'dagger');
    expect(hitEvents.length).toBe(1);
  });
});
