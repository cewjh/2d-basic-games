import { createRng, EventLedger, FixedStepClock, type SeededRng, type TimedEvent } from '@games/core';
import {
  angleDiff,
  BASE_BALL_RADIUS,
  BASE_MAX_SPEED,
  clampFighterVelocity,
  createArenaBounds,
  doesSegmentHitCircle,
  doesSegmentHitShieldArc,
  getMeleeSegment,
  isPointOnShieldArc,
  normalizeAngle,
  resolveBallPairCollision,
  segmentsIntersectOrClose,
  shrinkArenaBounds,
  stepBallMotion
} from './physics';
import type {
  ArenaPickup,
  FighterState,
  IntroWheelEntry,
  IntroWheelState,
  MatchSummary,
  ProjectileState,
  ScenarioConfig,
  SimEvent,
  SimState,
  WeaponId
} from './types';
import {
  applyWeaponScaling,
  ARMED_WEAPON_IDS,
  createInitialScaling,
  getEffectiveBlastRadius,
  getEffectiveDamage,
  getEffectiveSpinSpeed,
  getEffectiveVolleyCount,
  getUnarmedContactDamage,
  isMeleeWeapon,
  WEAPON_SPECS
} from './weapons';
import { cloneScenario, isTeamBattle } from './scenario';

export const SIM_HZ = 120;
export const HIT_IFRAME_SEC = 0.16;
export const PARRY_COOLDOWN_SEC = 0.12;
export const PARRY_HITSTOP_SEC = 0.05;
export const HIT_HITSTOP_SEC = 0.055;
export const KO_HITSTOP_SEC = 0.09;
export const INTRO_WHEEL_DURATION_SEC = 2.5;
export const COUNTDOWN_DURATION_SEC = 0.8;
export const PICKUP_INITIAL_DELAY_SEC = 0.8;
export const PICKUP_INTERVAL_SEC = 3.2;
export const MAX_ACTIVE_PICKUPS = 3;
export const PICKUP_RADIUS = 24;
export const MAX_REFLECT_COUNT = 4;
export const DEFAULT_MAX_DURATION_SEC = 120;
export const SUDDEN_DEATH_TIME_SEC = 60;

function pairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;
}

function directedPairKey(attackerId: string, victimId: string): string {
  return `${attackerId}->${victimId}`;
}

export class WeaponBallEngine {
  private readonly clock: FixedStepClock;
  private rng: SeededRng;
  private readonly ledger: EventLedger<SimEvent>;
  private state: SimState;
  private hitCooldowns = new Map<string, number>();
  private parryCooldowns = new Map<string, number>();
  private nextProjectileSeq = 0;
  private nextPickupSeq = 0;
  private pickupSpawnTimerSec = PICKUP_INITIAL_DELAY_SEC;
  private lastLeaderTeam: string | null = null;

  constructor(scenario: ScenarioConfig) {
    this.clock = new FixedStepClock({ hz: SIM_HZ, maxSubSteps: 8 });
    this.rng = createRng(scenario.seed);
    this.ledger = new EventLedger<SimEvent>();
    this.state = this.buildInitialState(cloneScenario(scenario));
  }

  getState(): SimState {
    return this.state;
  }

  getSummary(): MatchSummary | null {
    return this.state.summary;
  }

  drainEvents(): TimedEvent<SimEvent>[] {
    return this.ledger.drain();
  }

  getAllEvents(): readonly TimedEvent<SimEvent>[] {
    return this.ledger.all();
  }

  reset(scenarioOverride?: ScenarioConfig): void {
    const nextScenario = cloneScenario(scenarioOverride ?? this.state.scenario);
    this.clock.reset();
    this.rng = createRng(nextScenario.seed);
    this.ledger.clear();
    this.hitCooldowns.clear();
    this.parryCooldowns.clear();
    this.nextProjectileSeq = 0;
    this.nextPickupSeq = 0;
    this.pickupSpawnTimerSec = PICKUP_INITIAL_DELAY_SEC;
    this.lastLeaderTeam = null;
    this.state = this.buildInitialState(nextScenario);
  }

  stepFixedTick(): number {
    return this.update(this.clock.dt);
  }

  update(frameDeltaSec: number): number {
    if (this.state.phase === 'finished') {
      return 0;
    }
    const steps = this.clock.advance(frameDeltaSec, (dt, tick) => {
      this.stepTick(dt, tick);
    });
    this.state.hitstopRemainingSec = this.clock.hitstopRemainingSec;
    return steps;
  }

  private buildInitialState(scenario: ScenarioConfig): SimState {
    const arena = createArenaBounds(scenario.arena);
    const fighters = this.spawnFighters(scenario, arena.centerX, arena.centerY, arena.size);
    const introWheel = scenario.introWheel ? this.createIntroWheel(fighters) : null;

    return {
      tick: 0,
      elapsedSec: 0,
      fightElapsedSec: 0,
      phase: scenario.introWheel ? 'intro_wheel' : 'countdown',
      countdownRemainingSec: COUNTDOWN_DURATION_SEC,
      hitstopRemainingSec: 0,
      arena,
      fighters,
      projectiles: [],
      pickups: [],
      introWheel,
      leadChanges: 0,
      summary: null,
      scenario
    };
  }

  private spawnFighters(
    scenario: ScenarioConfig,
    centerX: number,
    centerY: number,
    arenaSize: number
  ): FighterState[] {
    const configs = scenario.fighters;
    const count = configs.length;
    const fighters: FighterState[] = [];

    const hasBoss = scenario.mode === 'boss-raid' && count > 1;
    const bossIndex = hasBoss
      ? configs.findIndex((f) => (f.radiusScale ?? 1) > 1.2 || f.team === 'Boss')
      : -1;
    const challengerCount = bossIndex >= 0 ? count - 1 : count;
    let challengerSlot = 0;

    for (let i = 0; i < count; i += 1) {
      const cfg = configs[i]!;
      const scale = cfg.radiusScale ?? 1;
      const radius = BASE_BALL_RADIUS * scale;
      let x = centerX;
      let y = centerY;

      if (i === bossIndex) {
        x = centerX;
        y = centerY;
      } else if (count === 2 && bossIndex < 0) {
        const offsetX = arenaSize * 0.25;
        x = i === 0 ? centerX - offsetX : centerX + offsetX;
        y = scenario.arena.gravityEnabled ? centerY - 60 : centerY;
      } else {
        const orbitRadius = arenaSize * 0.31;
        const slotCount = Math.max(1, challengerCount);
        const angle = (Math.PI * 2 * challengerSlot) / slotCount - Math.PI * 0.5;
        x = centerX + Math.cos(angle) * orbitRadius;
        y = centerY + Math.sin(angle) * orbitRadius;
        challengerSlot += 1;
      }

      const halfArena = arenaSize * 0.5;
      const minX = centerX - halfArena + radius;
      const maxX = centerX + halfArena - radius;
      const minY = centerY - halfArena + radius;
      const maxY = centerY + halfArena - radius;
      x = Math.max(minX, Math.min(maxX, x));
      y = Math.max(minY, Math.min(maxY, y));

      const speed = this.rng.range(380, 460);
      const baseAngle = this.rng.range(0.25, Math.PI * 2 - 0.25);
      let vx = Math.cos(baseAngle) * speed;
      let vy = Math.sin(baseAngle) * speed;
      if (Math.abs(vx) < 110) {
        vx = (vx >= 0 ? 1 : -1) * 140;
      }
      if (Math.abs(vy) < 110) {
        vy = (vy >= 0 ? 1 : -1) * 140;
      }

      const team = cfg.team ?? cfg.id;
      const startWeapon: WeaponId =
        scenario.introWheel || scenario.weaponMode === 'pickup' ? 'unarmed' : cfg.weaponId;
      const spinDir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const initialAngle = this.rng.range(0, Math.PI * 2);

      const fighter: FighterState = {
        id: cfg.id,
        label: cfg.label,
        team,
        color: cfg.color,
        accentColor: cfg.accentColor,
        avatarUrl: cfg.avatarUrl,
        hpDisplay: cfg.hpDisplay,
        weaponId: startWeapon,
        x,
        y,
        vx,
        vy,
        radius,
        mass: scale * scale,
        hp: cfg.maxHp,
        maxHp: cfg.maxHp,
        alive: true,
        weaponAngle: initialAngle,
        prevWeaponAngle: initialAngle,
        spinDir,
        fireCooldownSec: 0.35 + i * 0.12,
        hitFlashSec: 0,
        poisonStacks: 0,
        poisonTickTimerSec: 0,
        poisonSourceId: null,
        scaling: createInitialScaling(),
        stats: {
          fighterId: cfg.id,
          label: cfg.label,
          team,
          weaponId: startWeapon,
          damageDealt: 0,
          damageTaken: 0,
          hitsLanded: 0,
          parries: 0,
          kos: 0,
          poisonDamageDealt: 0,
          projectilesReflected: 0,
          finalHp: cfg.maxHp,
          maxHp: cfg.maxHp,
          alive: true
        }
      };
      clampFighterVelocity(fighter);
      fighters.push(fighter);
    }

    return fighters;
  }

  private emit(payload: SimEvent): void {
    this.ledger.record(this.state.tick, this.state.elapsedSec, payload);
  }

  private decrementCooldowns(dt: number): void {
    for (const [key, value] of this.hitCooldowns) {
      const next = value - dt;
      if (next <= 0) {
        this.hitCooldowns.delete(key);
      } else {
        this.hitCooldowns.set(key, next);
      }
    }
    for (const [key, value] of this.parryCooldowns) {
      const next = value - dt;
      if (next <= 0) {
        this.parryCooldowns.delete(key);
      } else {
        this.parryCooldowns.set(key, next);
      }
    }
  }

  private stepTick(dt: number, tick: number): void {
    if (this.state.phase === 'finished') {
      return;
    }

    this.state.tick = tick;
    this.state.elapsedSec = tick * dt;
    this.decrementCooldowns(dt);

    for (const fighter of this.state.fighters) {
      if (fighter.hitFlashSec > 0) {
        fighter.hitFlashSec = Math.max(0, fighter.hitFlashSec - dt);
      }
    }

    if (this.state.phase === 'intro_wheel') {
      this.stepIntroWheel(dt);
      return;
    }

    if (this.state.phase === 'countdown') {
      this.state.countdownRemainingSec = Math.max(0, this.state.countdownRemainingSec - dt);
      if (this.state.countdownRemainingSec <= 0) {
        this.state.phase = 'fighting';
        this.emit({ type: 'phase_change', from: 'countdown', to: 'fighting' });
      }
      return;
    }

    if (this.state.phase !== 'fighting') {
      return;
    }

    this.state.fightElapsedSec += dt;

    // Continuous arena shrink + sudden death acceleration to guarantee match termination
    if (this.state.arena.shrinkArena && this.state.arena.shrinkRate > 0) {
      shrinkArenaBounds(this.state.arena, this.state.arena.shrinkRate * dt);
    } else if (this.state.fightElapsedSec > SUDDEN_DEATH_TIME_SEC) {
      shrinkArenaBounds(this.state.arena, 12 * dt);
    }

    this.stepPickups(dt);
    this.stepFighterMotionAndWeapons(dt);
    this.stepRangedFiring(dt);
    this.resolveBallCollisionsAndContact();
    this.resolveWeaponClashes();
    this.resolveMeleeHits();
    this.stepProjectiles(dt);
    this.stepPoisonDot(dt);
    this.updateLeadChanges();
    this.checkMatchCompletion();
  }

  private stepFighterMotionAndWeapons(dt: number): void {
    for (const fighter of this.state.fighters) {
      if (!fighter.alive) {
        continue;
      }
      const wallHit = stepBallMotion(fighter, this.state.arena, dt, this.rng);
      if (wallHit.bounced) {
        this.emit({
          type: 'bounce',
          fighterId: fighter.id,
          x: wallHit.x,
          y: wallHit.y,
          intensity: wallHit.intensity
        });
      }
      fighter.prevWeaponAngle = fighter.weaponAngle;
      const spinSpeed = getEffectiveSpinSpeed(fighter);
      fighter.weaponAngle = normalizeAngle(fighter.weaponAngle + fighter.spinDir * spinSpeed * dt);
    }
  }

  private stepRangedFiring(dt: number): void {
    for (const fighter of this.state.fighters) {
      if (!fighter.alive) {
        continue;
      }
      const spec = WEAPON_SPECS[fighter.weaponId];
      if (spec.fireIntervalSec <= 0) {
        continue;
      }

      fighter.fireCooldownSec -= dt;
      if (fighter.fireCooldownSec > 0) {
        continue;
      }
      fighter.fireCooldownSec = spec.fireIntervalSec;

      if (fighter.weaponId === 'bow') {
        const volley = getEffectiveVolleyCount(fighter);
        const spreadStep = 0.13;
        const baseAngle = fighter.weaponAngle;
        const damage = getEffectiveDamage(fighter);
        for (let i = 0; i < volley; i += 1) {
          const offset = (i - (volley - 1) * 0.5) * spreadStep;
          const dir = baseAngle + offset;
          const muzzleDist = fighter.radius + 18;
          const px = fighter.x + Math.cos(dir) * muzzleDist;
          const py = fighter.y + Math.sin(dir) * muzzleDist;
          this.nextProjectileSeq += 1;
          this.state.projectiles.push({
            id: `proj-${this.nextProjectileSeq}`,
            kind: 'arrow',
            ownerId: fighter.id,
            team: fighter.team,
            color: spec.color,
            x: px,
            y: py,
            prevX: fighter.x,
            prevY: fighter.y,
            vx: Math.cos(dir) * spec.projectileSpeed,
            vy: Math.sin(dir) * spec.projectileSpeed,
            radius: spec.projectileRadius,
            damage,
            blastRadius: 0,
            reflectedCount: 0,
            ageSec: 0
          });
        }
        fighter.vx -= Math.cos(baseAngle) * 95;
        fighter.vy -= Math.sin(baseAngle) * 95;
        clampFighterVelocity(fighter);
        this.emit({
          type: 'projectile_fire',
          ownerId: fighter.id,
          kind: 'arrow',
          x: fighter.x,
          y: fighter.y,
          count: volley
        });
      } else if (fighter.weaponId === 'staff') {
        const dir = fighter.weaponAngle;
        const muzzleDist = fighter.radius + 22;
        const px = fighter.x + Math.cos(dir) * muzzleDist;
        const py = fighter.y + Math.sin(dir) * muzzleDist;
        const damage = getEffectiveDamage(fighter);
        const blastRadius = getEffectiveBlastRadius(fighter);
        this.nextProjectileSeq += 1;
        this.state.projectiles.push({
          id: `proj-${this.nextProjectileSeq}`,
          kind: 'fireball',
          ownerId: fighter.id,
          team: fighter.team,
          color: spec.color,
          x: px,
          y: py,
          prevX: fighter.x,
          prevY: fighter.y,
          vx: Math.cos(dir) * spec.projectileSpeed,
          vy: Math.sin(dir) * spec.projectileSpeed,
          radius: spec.projectileRadius,
          damage,
          blastRadius,
          reflectedCount: 0,
          ageSec: 0
        });
        fighter.vx -= Math.cos(dir) * 70;
        fighter.vy -= Math.sin(dir) * 70;
        clampFighterVelocity(fighter);
        this.emit({
          type: 'projectile_fire',
          ownerId: fighter.id,
          kind: 'fireball',
          x: fighter.x,
          y: fighter.y,
          count: 1
        });
      }
    }
  }

  private resolveBallCollisionsAndContact(): void {
    const fighters = this.state.fighters;
    for (let i = 0; i < fighters.length; i += 1) {
      const a = fighters[i]!;
      if (!a.alive) {
        continue;
      }
      for (let j = i + 1; j < fighters.length; j += 1) {
        const b = fighters[j]!;
        if (!b.alive) {
          continue;
        }
        const collision = resolveBallPairCollision(a, b);
        if (collision.collided && a.team !== b.team) {
          if (a.weaponId === 'unarmed') {
            this.handleUnarmedContact(a, b, collision.contactX, collision.contactY);
          }
          if (b.alive && a.alive && b.weaponId === 'unarmed') {
            this.handleUnarmedContact(b, a, collision.contactX, collision.contactY);
          }
        }

        if (a.alive && b.alive && a.team !== b.team) {
          if (a.weaponId === 'shield') {
            this.tryShieldBodyTouch(a, b);
          }
          if (b.weaponId === 'shield') {
            this.tryShieldBodyTouch(b, a);
          }
        }
      }
    }
  }

  private handleUnarmedContact(
    attacker: FighterState,
    victim: FighterState,
    contactX: number,
    contactY: number
  ): void {
    const cdKey = directedPairKey(attacker.id, victim.id);
    if (this.hitCooldowns.has(cdKey)) {
      return;
    }

    const damage = getUnarmedContactDamage(attacker, BASE_MAX_SPEED);
    if (victim.weaponId === 'shield' && isPointOnShieldArc(victim, attacker.x, attacker.y, attacker.radius + 14)) {
      this.hitCooldowns.set(cdKey, HIT_IFRAME_SEC);
      this.applyDamage(victim, attacker, damage, 'shield', contactX, contactY, true);
      victim.stats.parries += 1;
      this.emit({
        type: 'parry',
        fighterAId: victim.id,
        fighterBId: attacker.id,
        x: contactX,
        y: contactY,
        reflected: true
      });
      this.clock.triggerHitstop(PARRY_HITSTOP_SEC);
      return;
    }

    this.hitCooldowns.set(cdKey, HIT_IFRAME_SEC);
    this.applyDamage(attacker, victim, damage, 'unarmed', contactX, contactY, false);
    applyWeaponScaling(attacker, 'hit');
    this.clock.triggerHitstop(HIT_HITSTOP_SEC);
  }

  private tryShieldBodyTouch(shieldFighter: FighterState, enemy: FighterState): void {
    const cdKey = directedPairKey(shieldFighter.id, enemy.id);
    if (this.hitCooldowns.has(cdKey)) {
      return;
    }
    const dx = enemy.x - shieldFighter.x;
    const dy = enemy.y - shieldFighter.y;
    const dist = Math.hypot(dx, dy);
    const orbitR = shieldFighter.radius + 18;
    if (dist <= orbitR + enemy.radius && isPointOnShieldArc(shieldFighter, enemy.x, enemy.y, enemy.radius + 16)) {
      this.hitCooldowns.set(cdKey, HIT_IFRAME_SEC);
      applyWeaponScaling(shieldFighter, 'body_touch');
      if (dist > 1e-4) {
        enemy.vx += (dx / dist) * 240;
        enemy.vy += (dy / dist) * 240;
        clampFighterVelocity(enemy);
      }
    }
  }

  private resolveWeaponClashes(): void {
    const fighters = this.state.fighters;
    for (let i = 0; i < fighters.length; i += 1) {
      const a = fighters[i]!;
      if (!a.alive || a.weaponId === 'unarmed') {
        continue;
      }
      for (let j = i + 1; j < fighters.length; j += 1) {
        const b = fighters[j]!;
        if (!b.alive || b.weaponId === 'unarmed' || a.team === b.team) {
          continue;
        }
        const pKey = pairKey(a.id, b.id);
        if (this.parryCooldowns.has(pKey)) {
          continue;
        }

        const aMelee = isMeleeWeapon(a.weaponId);
        const bMelee = isMeleeWeapon(b.weaponId);

        if (aMelee && bMelee) {
          const segA = getMeleeSegment(a);
          const segB = getMeleeSegment(b);
          const minDist = (segA.width + segB.width) * 0.5;
          const clash = segmentsIntersectOrClose(
            segA.ax,
            segA.ay,
            segA.bx,
            segA.by,
            segB.ax,
            segB.ay,
            segB.bx,
            segB.by,
            minDist
          );
          if (clash.hit) {
            this.triggerParry(a, b, clash.x, clash.y, false);
          }
        } else if (aMelee && b.weaponId === 'shield') {
          this.checkMeleeVsShield(a, b, pKey);
        } else if (bMelee && a.weaponId === 'shield') {
          this.checkMeleeVsShield(b, a, pKey);
        }
      }
    }
  }

  private checkMeleeVsShield(meleeFighter: FighterState, shieldFighter: FighterState, pKey: string): void {
    const seg = getMeleeSegment(meleeFighter);
    const hit = doesSegmentHitShieldArc(
      shieldFighter,
      seg.ax,
      seg.ay,
      seg.bx,
      seg.by,
      seg.width * 0.5 + 8
    );
    if (!hit.hit) {
      return;
    }
    this.parryCooldowns.set(pKey, PARRY_COOLDOWN_SEC);
    this.hitCooldowns.set(directedPairKey(meleeFighter.id, shieldFighter.id), HIT_IFRAME_SEC);
    meleeFighter.spinDir = meleeFighter.spinDir === 1 ? -1 : 1;
    shieldFighter.spinDir = shieldFighter.spinDir === 1 ? -1 : 1;
    this.pushFightersApart(meleeFighter, shieldFighter, 260);
    shieldFighter.stats.parries += 1;

    // Shield reflects attacker's own weapon damage back and blocks attacker scaling
    const reflectedDmg = Math.max(2, Math.round(getEffectiveDamage(meleeFighter)));
    this.applyDamage(shieldFighter, meleeFighter, reflectedDmg, 'shield', hit.x, hit.y, true);
    this.emit({
      type: 'parry',
      fighterAId: shieldFighter.id,
      fighterBId: meleeFighter.id,
      x: hit.x,
      y: hit.y,
      reflected: true
    });
    this.clock.triggerHitstop(PARRY_HITSTOP_SEC);
  }

  private triggerParry(
    a: FighterState,
    b: FighterState,
    x: number,
    y: number,
    reflected: boolean
  ): void {
    this.parryCooldowns.set(pairKey(a.id, b.id), PARRY_COOLDOWN_SEC);
    a.spinDir = a.spinDir === 1 ? -1 : 1;
    b.spinDir = b.spinDir === 1 ? -1 : 1;
    a.stats.parries += 1;
    b.stats.parries += 1;
    this.pushFightersApart(a, b, 260);
    this.emit({
      type: 'parry',
      fighterAId: a.id,
      fighterBId: b.id,
      x,
      y,
      reflected
    });
    this.clock.triggerHitstop(PARRY_HITSTOP_SEC);
  }

  private resolveMeleeHits(): void {
    const fighters = this.state.fighters;
    for (const attacker of fighters) {
      if (!attacker.alive || !isMeleeWeapon(attacker.weaponId)) {
        continue;
      }

      const signedDelta = angleDiff(attacker.weaponAngle, attacker.prevWeaponAngle);
      const subSteps = Math.abs(signedDelta) > 0.22 ? 3 : 1;

      for (const victim of fighters) {
        if (!victim.alive || victim.team === attacker.team) {
          continue;
        }
        const cdKey = directedPairKey(attacker.id, victim.id);
        if (this.hitCooldowns.has(cdKey)) {
          continue;
        }

        let hitResult: { hit: boolean; x: number; y: number } = { hit: false, x: 0, y: 0 };
        for (let s = 1; s <= subSteps; s += 1) {
          const t = s / subSteps;
          const angle = normalizeAngle(attacker.prevWeaponAngle + signedDelta * t);
          const seg = getMeleeSegment(attacker, angle);
          const check = doesSegmentHitCircle(
            seg.ax,
            seg.ay,
            seg.bx,
            seg.by,
            victim.x,
            victim.y,
            victim.radius + seg.width * 0.45
          );
          if (check.hit) {
            hitResult = check;
            break;
          }
        }

        if (!hitResult.hit) {
          continue;
        }

        // If victim holds a shield and the arc blocks the hit point, reflect instead
        if (
          victim.weaponId === 'shield' &&
          isPointOnShieldArc(victim, hitResult.x, hitResult.y, 20)
        ) {
          this.checkMeleeVsShield(attacker, victim, pairKey(attacker.id, victim.id));
          continue;
        }

        this.hitCooldowns.set(cdKey, HIT_IFRAME_SEC);
        const dmg = this.scaleSuddenDeathDamage(getEffectiveDamage(attacker));
        this.applyDamage(
          attacker,
          victim,
          dmg,
          attacker.weaponId,
          hitResult.x,
          hitResult.y,
          false
        );
        this.pushFightersApart(attacker, victim, 260);
        applyWeaponScaling(attacker, 'hit');
        if (attacker.weaponId === 'scythe' && victim.alive) {
          victim.poisonStacks += 1;
          victim.poisonSourceId = attacker.id;
        }
        this.clock.triggerHitstop(HIT_HITSTOP_SEC);
      }
    }
  }

  private stepProjectiles(dt: number): void {
    const remaining: ProjectileState[] = [];
    const arena = this.state.arena;

    for (const proj of this.state.projectiles) {
      proj.prevX = proj.x;
      proj.prevY = proj.y;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.ageSec += dt;

      // Wall impact check
      if (
        proj.x - proj.radius <= arena.left ||
        proj.x + proj.radius >= arena.right ||
        proj.y - proj.radius <= arena.top ||
        proj.y + proj.radius >= arena.bottom
      ) {
        if (proj.kind === 'fireball') {
          const clampedX = Math.max(arena.left, Math.min(arena.right, proj.x));
          const clampedY = Math.max(arena.top, Math.min(arena.bottom, proj.y));
          this.triggerExplosion(proj, clampedX, clampedY, false);
        }
        continue;
      }

      let consumed = false;
      let reflectedThisStep = false;

      for (const target of this.state.fighters) {
        if (!target.alive || target.team === proj.team) {
          continue;
        }

        // Check Shield arc reflection first
        if (target.weaponId === 'shield') {
          const shieldHit = doesSegmentHitShieldArc(
            target,
            proj.prevX,
            proj.prevY,
            proj.x,
            proj.y,
            proj.radius + 10
          );
          if (shieldHit.hit) {
            if (proj.reflectedCount >= MAX_REFLECT_COUNT) {
              consumed = true;
              break;
            }
            this.reflectProjectile(proj, target, shieldHit.x, shieldHit.y);
            reflectedThisStep = true;
            break;
          }
        }

        // Melee blades can deflect arrows
        if (proj.kind === 'arrow' && isMeleeWeapon(target.weaponId)) {
          const seg = getMeleeSegment(target);
          const deflect = segmentsIntersectOrClose(
            proj.prevX,
            proj.prevY,
            proj.x,
            proj.y,
            seg.ax,
            seg.ay,
            seg.bx,
            seg.by,
            proj.radius + seg.width * 0.5
          );
          if (deflect.hit) {
            if (proj.reflectedCount >= MAX_REFLECT_COUNT) {
              consumed = true;
              break;
            }
            this.reflectProjectile(proj, target, deflect.x, deflect.y);
            reflectedThisStep = true;
            break;
          }
        }

        // Swept body hit
        const bodyHit = doesSegmentHitCircle(
          proj.prevX,
          proj.prevY,
          proj.x,
          proj.y,
          target.x,
          target.y,
          target.radius + proj.radius
        );
        if (bodyHit.hit) {
          const owner = this.findFighter(proj.ownerId);
          if (proj.kind === 'arrow') {
            const dmg = this.scaleSuddenDeathDamage(proj.damage);
            this.applyDamage(owner, target, dmg, 'bow', bodyHit.x, bodyHit.y, proj.reflectedCount > 0);
            if (owner && owner.weaponId === 'bow' && proj.reflectedCount === 0) {
              applyWeaponScaling(owner, 'hit');
            }
            this.clock.triggerHitstop(HIT_HITSTOP_SEC);
          } else {
            this.triggerExplosion(proj, bodyHit.x, bodyHit.y, true);
          }
          consumed = true;
          break;
        }
      }

      if (!consumed && (reflectedThisStep || proj.ageSec < 6)) {
        remaining.push(proj);
      }
    }

    this.state.projectiles = remaining;
  }

  private reflectProjectile(
    proj: ProjectileState,
    reflector: FighterState,
    x: number,
    y: number
  ): void {
    const dx = proj.x - reflector.x;
    const dy = proj.y - reflector.y;
    const len = Math.hypot(dx, dy);
    const speed = Math.hypot(proj.vx, proj.vy);
    if (len > 1e-4) {
      proj.vx = (dx / len) * speed;
      proj.vy = (dy / len) * speed;
    } else {
      proj.vx = -proj.vx;
      proj.vy = -proj.vy;
    }
    proj.x = x + (proj.vx / Math.max(1, speed)) * 12;
    proj.y = y + (proj.vy / Math.max(1, speed)) * 12;
    proj.ownerId = reflector.id;
    proj.team = reflector.team;
    proj.color = reflector.color;
    proj.reflectedCount += 1;
    reflector.stats.projectilesReflected += 1;
    this.emit({
      type: 'projectile_reflect',
      reflectorId: reflector.id,
      projectileId: proj.id,
      x,
      y,
      reflectedCount: proj.reflectedCount
    });
    this.clock.triggerHitstop(PARRY_HITSTOP_SEC * 0.7);
  }

  private triggerExplosion(
    proj: ProjectileState,
    x: number,
    y: number,
    directBodyHit: boolean
  ): void {
    const owner = this.findFighter(proj.ownerId);
    const dmg = this.scaleSuddenDeathDamage(proj.damage);
    this.emit({
      type: 'explosion',
      ownerId: proj.ownerId,
      x,
      y,
      radius: proj.blastRadius,
      damage: dmg
    });

    let hitEnemy = directBodyHit;
    for (const target of this.state.fighters) {
      if (!target.alive || target.team === proj.team) {
        continue;
      }
      const dist = Math.hypot(target.x - x, target.y - y);
      if (dist <= proj.blastRadius + target.radius) {
        hitEnemy = true;
        this.applyDamage(owner, target, dmg, 'staff', target.x, target.y, proj.reflectedCount > 0);
        if (dist > 1e-4) {
          target.vx += ((target.x - x) / dist) * 240;
          target.vy += ((target.y - y) / dist) * 240;
          clampFighterVelocity(target);
        }
      }
    }

    if (hitEnemy && owner && owner.weaponId === 'staff' && proj.reflectedCount === 0) {
      applyWeaponScaling(owner, 'hit');
    }
    if (hitEnemy) {
      this.clock.triggerHitstop(HIT_HITSTOP_SEC);
    }
  }

  private stepPoisonDot(dt: number): void {
    for (const victim of this.state.fighters) {
      if (!victim.alive || victim.poisonStacks <= 0) {
        continue;
      }
      victim.poisonTickTimerSec += dt;
      if (victim.poisonTickTimerSec < 1.0) {
        continue;
      }
      victim.poisonTickTimerSec -= 1.0;
      const dmg = Math.max(1, Math.round(this.scaleSuddenDeathDamage(victim.poisonStacks)));
      const source = victim.poisonSourceId ? this.findFighter(victim.poisonSourceId) : undefined;
      if (source) {
        source.stats.poisonDamageDealt += dmg;
      }
      this.emit({
        type: 'poison_tick',
        sourceId: victim.poisonSourceId ?? 'poison',
        victimId: victim.id,
        damage: dmg,
        stacks: victim.poisonStacks,
        x: victim.x,
        y: victim.y
      });
      this.applyRawDamage(source, victim, dmg, victim.x, victim.y);
    }
  }

  private scaleSuddenDeathDamage(rawDamage: number): number {
    if (this.state.fightElapsedSec > SUDDEN_DEATH_TIME_SEC) {
      return Math.ceil(rawDamage * 1.5);
    }
    return Math.max(1, Math.round(rawDamage));
  }

  private applyDamage(
    attacker: FighterState | undefined,
    victim: FighterState,
    damage: number,
    weaponId: WeaponId,
    x: number,
    y: number,
    reflected: boolean
  ): void {
    if (!victim.alive) {
      return;
    }
    const applied = Math.max(1, Math.round(damage));
    if (attacker) {
      attacker.stats.hitsLanded += 1;
    }
    this.emit({
      type: 'hit',
      attackerId: attacker?.id ?? 'unknown',
      victimId: victim.id,
      weaponId,
      damage: applied,
      x,
      y,
      reflected
    });
    this.applyRawDamage(attacker, victim, applied, x, y);
  }

  private applyRawDamage(
    attacker: FighterState | undefined,
    victim: FighterState,
    applied: number,
    x: number,
    y: number
  ): void {
    if (!victim.alive) {
      return;
    }
    const actualDmg = Math.min(victim.hp, applied);
    victim.hp = Math.max(0, victim.hp - actualDmg);
    victim.hitFlashSec = 0.12;
    victim.stats.damageTaken += actualDmg;
    victim.stats.finalHp = victim.hp;
    if (attacker) {
      attacker.stats.damageDealt += actualDmg;
    }

    if (victim.hp <= 0) {
      victim.alive = false;
      victim.stats.alive = false;
      if (attacker) {
        attacker.stats.kos += 1;
      }
      this.emit({
        type: 'ko',
        killerId: attacker?.id ?? null,
        victimId: victim.id,
        x,
        y
      });
      this.clock.triggerHitstop(KO_HITSTOP_SEC);
      if (this.state.arena.shrinkArena) {
        shrinkArenaBounds(this.state.arena, 48);
      }
    }
  }

  private pushFightersApart(a: FighterState, b: FighterState, impulse: number): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 1e-4 ? dx / dist : 1;
    const ny = dist > 1e-4 ? dy / dist : 0;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    clampFighterVelocity(a);
    clampFighterVelocity(b);
  }

  private findFighter(id: string): FighterState | undefined {
    return this.state.fighters.find((f) => f.id === id);
  }

  private createIntroWheel(fighters: readonly FighterState[]): IntroWheelState {
    const pool = [...ARMED_WEAPON_IDS];
    // Deterministic Fisher-Yates shuffle for varied distribution
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = this.rng.int(0, i);
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }

    const count = Math.max(1, fighters.length);
    const entries: IntroWheelEntry[] = fighters.map((fighter, idx) => {
      const weaponId = idx < pool.length ? pool[idx]! : this.rng.pick(ARMED_WEAPON_IDS);
      const t = count === 1 ? 0.5 : idx / (count - 1);
      const revealTimeSec = 1.2 + t * 1.05;
      return {
        fighterId: fighter.id,
        fighterLabel: fighter.label,
        targetWeaponId: weaponId,
        revealTimeSec,
        revealed: false
      };
    });

    return {
      active: true,
      elapsedSec: 0,
      durationSec: INTRO_WHEEL_DURATION_SEC,
      wheelAngle: 0,
      lastSegmentIndex: -1,
      entries
    };
  }

  private stepIntroWheel(dt: number): void {
    const wheel = this.state.introWheel;
    if (!wheel) {
      this.state.phase = 'countdown';
      return;
    }

    wheel.elapsedSec = Math.min(wheel.durationSec, wheel.elapsedSec + dt);
    const progress = Math.min(1, wheel.elapsedSec / wheel.durationSec);
    const eased = 1 - Math.pow(1 - progress, 3);
    wheel.wheelAngle = 4 * Math.PI * 2 * eased;

    const segmentIndex = Math.floor(wheel.wheelAngle / (Math.PI / 4));
    if (segmentIndex !== wheel.lastSegmentIndex) {
      wheel.lastSegmentIndex = segmentIndex;
      this.emit({ type: 'wheel_tick', segmentIndex });
    }

    for (const entry of wheel.entries) {
      if (!entry.revealed && wheel.elapsedSec >= entry.revealTimeSec) {
        this.lockWheelEntry(entry);
      }
    }

    if (wheel.elapsedSec >= wheel.durationSec) {
      for (const entry of wheel.entries) {
        if (!entry.revealed) {
          this.lockWheelEntry(entry);
        }
      }
      wheel.active = false;
      this.state.phase = 'countdown';
      this.emit({ type: 'phase_change', from: 'intro_wheel', to: 'countdown' });
    }
  }

  private lockWheelEntry(entry: IntroWheelEntry): void {
    entry.revealed = true;
    const fighter = this.findFighter(entry.fighterId);
    if (fighter) {
      fighter.weaponId = entry.targetWeaponId;
      fighter.stats.weaponId = entry.targetWeaponId;
      fighter.scaling = createInitialScaling();
      fighter.fireCooldownSec = 0.3;
    }
    this.emit({
      type: 'wheel_lock',
      fighterId: entry.fighterId,
      weaponId: entry.targetWeaponId
    });
  }

  private stepPickups(dt: number): void {
    if (this.state.scenario.weaponMode !== 'pickup') {
      return;
    }

    const arena = this.state.arena;
    const margin = Math.min(75, arena.size * 0.25);

    // Clamp existing pickups inside shrinking arena
    for (const pickup of this.state.pickups) {
      pickup.x = Math.max(arena.left + margin, Math.min(arena.right - margin, pickup.x));
      pickup.y = Math.max(arena.top + margin, Math.min(arena.bottom - margin, pickup.y));
    }

    const hasUnarmedAlive = this.state.fighters.some((f) => f.alive && f.weaponId === 'unarmed');
    if (hasUnarmedAlive && this.state.pickups.length < MAX_ACTIVE_PICKUPS) {
      this.pickupSpawnTimerSec -= dt;
      if (this.pickupSpawnTimerSec <= 0) {
        this.pickupSpawnTimerSec = PICKUP_INTERVAL_SEC;
        const minX = arena.left + margin;
        const maxX = Math.max(minX, arena.right - margin);
        const minY = arena.top + margin;
        const maxY = Math.max(minY, arena.bottom - margin);
        const weaponId = this.rng.pick(ARMED_WEAPON_IDS);
        this.nextPickupSeq += 1;
        const pickup: ArenaPickup = {
          id: `pickup-${this.nextPickupSeq}`,
          weaponId,
          x: this.rng.range(minX, maxX),
          y: this.rng.range(minY, maxY),
          radius: PICKUP_RADIUS,
          spawnTimeSec: this.state.fightElapsedSec
        };
        this.state.pickups.push(pickup);
        this.emit({
          type: 'pickup_spawn',
          pickupId: pickup.id,
          weaponId,
          x: pickup.x,
          y: pickup.y
        });
      }
    }

    if (this.state.pickups.length === 0) {
      return;
    }

    const remainingPickups: ArenaPickup[] = [];
    for (const pickup of this.state.pickups) {
      let claimed = false;
      for (const fighter of this.state.fighters) {
        if (!fighter.alive || fighter.weaponId !== 'unarmed') {
          continue;
        }
        const dist = Math.hypot(fighter.x - pickup.x, fighter.y - pickup.y);
        if (dist <= fighter.radius + pickup.radius) {
          fighter.weaponId = pickup.weaponId;
          fighter.stats.weaponId = pickup.weaponId;
          fighter.scaling = createInitialScaling();
          fighter.fireCooldownSec = 0.25;
          claimed = true;
          this.emit({
            type: 'pickup',
            fighterId: fighter.id,
            weaponId: pickup.weaponId,
            x: pickup.x,
            y: pickup.y
          });
          break;
        }
      }
      if (!claimed) {
        remainingPickups.push(pickup);
      }
    }
    this.state.pickups = remainingPickups;
  }

  private updateLeadChanges(): void {
    const teamHps = new Map<string, number>();
    for (const fighter of this.state.fighters) {
      if (!fighter.alive) {
        continue;
      }
      teamHps.set(fighter.team, (teamHps.get(fighter.team) ?? 0) + fighter.hp);
    }
    if (teamHps.size < 2) {
      return;
    }

    let bestTeam: string | null = null;
    let bestHp = -1;
    let secondHp = -1;
    for (const [team, totalHp] of teamHps) {
      if (totalHp > bestHp) {
        secondHp = bestHp;
        bestHp = totalHp;
        bestTeam = team;
      } else if (totalHp > secondHp) {
        secondHp = totalHp;
      }
    }

    if (bestTeam !== null && bestHp > secondHp) {
      if (this.lastLeaderTeam !== null && bestTeam !== this.lastLeaderTeam) {
        this.state.leadChanges += 1;
      }
      this.lastLeaderTeam = bestTeam;
    }
  }

  private checkMatchCompletion(): void {
    const aliveFighters = this.state.fighters.filter((f) => f.alive);
    const aliveTeams = new Set(aliveFighters.map((f) => f.team));
    const maxDur = this.state.scenario.maxDurationSec ?? DEFAULT_MAX_DURATION_SEC;

    if (aliveTeams.size <= 1 || this.state.fightElapsedSec >= maxDur) {
      const reason: 'ko' | 'timeout' = aliveTeams.size <= 1 ? 'ko' : 'timeout';
      this.finishMatch(reason, aliveFighters);
    }
  }

  private finishMatch(reason: 'ko' | 'timeout', aliveFighters: FighterState[]): void {
    const prevPhase = this.state.phase;
    this.state.phase = 'finished';

    let winnerId: string | null = null;
    let winnerTeam: string | null = null;
    let winnerLabel = 'Draw';

    if (aliveFighters.length > 0) {
      const teamGroups = new Map<
        string,
        { team: string; totalHp: number; totalDamage: number; fighters: FighterState[] }
      >();
      for (const f of aliveFighters) {
        const entry = teamGroups.get(f.team);
        if (entry) {
          entry.totalHp += f.hp;
          entry.totalDamage += f.stats.damageDealt;
          entry.fighters.push(f);
        } else {
          teamGroups.set(f.team, {
            team: f.team,
            totalHp: f.hp,
            totalDamage: f.stats.damageDealt,
            fighters: [f]
          });
        }
      }

      const sortedTeams = [...teamGroups.values()].sort(
        (a, b) => b.totalHp - a.totalHp || b.totalDamage - a.totalDamage
      );
      const winningTeam = sortedTeams[0]!;
      const sortedMembers = [...winningTeam.fighters].sort(
        (a, b) => b.hp - a.hp || b.stats.damageDealt - a.stats.damageDealt
      );
      const top = sortedMembers[0]!;

      winnerId = top.id;
      winnerTeam = winningTeam.team;
      const teamMatch =
        isTeamBattle(this.state.fighters) ||
        this.state.scenario.mode === 'teamfight' ||
        this.state.scenario.mode === 'boss-raid';
      winnerLabel = teamMatch ? winningTeam.team : top.label;
    }

    const statsPerFighter: MatchSummary['statsPerFighter'] = {};
    for (const f of this.state.fighters) {
      f.stats.finalHp = f.hp;
      f.stats.alive = f.alive;
      f.stats.weaponId = f.weaponId;
      statsPerFighter[f.id] = { ...f.stats };
    }

    this.state.summary = {
      winnerId,
      winnerTeam,
      winnerLabel,
      reason,
      durationSec: this.state.fightElapsedSec,
      totalTicks: this.state.tick,
      leadChanges: this.state.leadChanges,
      statsPerFighter
    };

    this.emit({ type: 'phase_change', from: prevPhase, to: 'finished' });
    this.emit({ type: 'match_end', winnerId, winnerTeam, reason });
  }
}
