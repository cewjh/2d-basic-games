import {
  createRng,
  EventLedger,
  FixedStepClock,
  resolveHpDisplayMode,
  type SeededRng,
  type TimedEvent
} from '@games/core';
import { ABILITY_SPECS, computeBallEffectiveDamage, hasAbility, isFusion } from './abilities';
import {
  computeLaneLayouts,
  generateLaneBlocks,
  resolveEffectiveLayoutMode
} from './course';
import { raycastBlocks, resolveBallToBallCollisions, stepBallSubstepped } from './physics';
import { cloneScenario, normalizeScenario } from './scenario';
import {
  DEFAULT_BALL_RADIUS,
  MAX_BALL_DAMAGE,
  SIM_HZ,
  type BallEntity,
  type BlockEntity,
  type BombProjectile,
  type LaneState,
  type RacerConfig,
  type RacerStats,
  type RaceSummary,
  type ScenarioConfig,
  type SimEvent,
  type SimState
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class BlockBreakerEngine {
  private scenario: ScenarioConfig;
  private rng: SeededRng;
  private clock: FixedStepClock;
  private ledger: EventLedger<SimEvent>;
  private state!: SimState;
  private racerMap = new Map<string, RacerConfig>();
  private racerOrder = new Map<string, number>();
  private nextEntitySeq = 1;
  private hitCombo = 0;

  constructor(initialScenario: ScenarioConfig) {
    this.scenario = this.sanitizeScenario(initialScenario);
    this.rng = createRng(this.scenario.seed);
    this.clock = new FixedStepClock({ hz: SIM_HZ, maxSubSteps: 12 });
    this.ledger = new EventLedger<SimEvent>();
    this.reset(this.scenario);
  }

  private sanitizeScenario(input: ScenarioConfig): ScenarioConfig {
    const normalized = normalizeScenario(input);
    return normalized.ok ? normalized.scenario : cloneScenario(input);
  }

  reset(nextScenario?: ScenarioConfig): void {
    if (nextScenario) {
      this.scenario = this.sanitizeScenario(nextScenario);
    }

    this.rng = createRng(this.scenario.seed);
    this.clock.reset();
    this.ledger.clear();
    this.nextEntitySeq = 1;
    this.hitCombo = 0;
    this.racerMap.clear();
    this.racerOrder.clear();

    const effectiveLayout = resolveEffectiveLayoutMode(
      this.scenario.layoutMode,
      this.scenario.racers.length
    );

    const laneBounds = computeLaneLayouts(
      effectiveLayout,
      this.scenario.racers,
      this.scenario.course
    );

    const stats: Record<string, RacerStats> = {};
    this.scenario.racers.forEach((racer, idx) => {
      this.racerMap.set(racer.id, racer);
      this.racerOrder.set(racer.id, idx);
      const secondaryColor = racer.secondaryAbility
        ? ABILITY_SPECS[racer.secondaryAbility].color
        : undefined;

      stats[racer.id] = {
        racerId: racer.id,
        label: racer.label,
        color: racer.color,
        secondaryColor,
        primaryAbility: racer.primaryAbility,
        secondaryAbility: racer.secondaryAbility,
        activeBalls: 1,
        blocksBroken: 0,
        totalDamage: 0,
        maxY: 0,
        progress: 0,
        currentDamage: racer.initialDamage ?? ABILITY_SPECS[racer.primaryAbility].baseDamage,
        bounces: 0
      };
    });

    const lanes: LaneState[] = laneBounds.map((bounds) => {
      const blocks = generateLaneBlocks(
        bounds.laneIndex,
        bounds.worldWidth,
        this.scenario.course,
        this.rng
      );
      const balls: BallEntity[] = [];
      const count = Math.max(1, bounds.racerIds.length);

      bounds.racerIds.forEach((racerId, slotIdx) => {
        const racer = this.racerMap.get(racerId);
        if (!racer) {
          return;
        }
        const spawnX = ((slotIdx + 1) / (count + 1)) * bounds.worldWidth;
        const spawnY = Math.max(44, Math.min(72, this.scenario.course.spawnZoneHeight * 0.44));
        const ball = this.createInitialBall(racer, bounds.laneIndex, spawnX, spawnY, slotIdx);
        balls.push(ball);
        const racerStats = stats[racer.id];
        if (racerStats) {
          racerStats.maxY = ball.y + ball.radius;
          racerStats.progress = clamp(racerStats.maxY / Math.max(1, bounds.finishY), 0, 1);
          racerStats.currentDamage = this.computeEffectiveDamage(ball);
        }
      });

      return {
        ...bounds,
        cameraY: 0,
        blocks,
        balls,
        bombs: [],
        beams: []
      };
    });

    this.state = {
      scenarioId: this.scenario.id,
      scenarioTitle: this.scenario.title,
      seed: this.scenario.seed,
      layoutMode: this.scenario.layoutMode,
      effectiveLayoutMode: effectiveLayout,
      phase: 'racing',
      tick: 0,
      elapsedSec: 0,
      maxDurationSec: this.scenario.course.maxDurationSec,
      lanes,
      stats,
      winnerId: null,
      summary: null
    };
  }

  private createInitialBall(
    racer: RacerConfig,
    laneIndex: number,
    spawnX: number,
    spawnY: number,
    slotIdx: number
  ): BallEntity {
    const primarySpec = ABILITY_SPECS[racer.primaryAbility];
    const secondarySpec = racer.secondaryAbility
      ? ABILITY_SPECS[racer.secondaryAbility]
      : undefined;

    const speed = racer.initialSpeed ?? primarySpec.baseSpeed;
    const baseDamage = racer.initialDamage ?? primarySpec.baseDamage;
    const fused = isFusion(racer);

    // Slight deterministic angle offset so vertical drops start angled cleanly
    const dirSign = slotIdx % 2 === 0 ? 1 : -1;
    const angleDeg = dirSign * (24 + this.rng.range(4, 14));
    const rad = (angleDeg * Math.PI) / 180;
    const vx = Math.sin(rad) * speed;
    const vy = Math.cos(rad) * speed;

    const dupInterval = fused ? 7.5 : 6.5;
    const bombInterval = fused ? 3.2 : 2.6;
    const laserInterval = 0.7;

    return {
      id: `ball-${this.nextEntitySeq++}`,
      racerId: racer.id,
      laneIndex,
      label: racer.label,
      color: racer.color,
      secondaryColor: secondarySpec?.color,
      accentColor: racer.accentColor ?? secondarySpec?.color ?? primarySpec.accentColor,
      avatarUrl: racer.avatarUrl,
      hpDisplay: resolveHpDisplayMode(racer),
      primaryAbility: racer.primaryAbility,
      secondaryAbility: racer.secondaryAbility,
      x: spawnX,
      y: spawnY,
      vx,
      vy,
      radius: racer.radius ?? DEFAULT_BALL_RADIUS,
      baseDamage,
      damageMultiplier: 1,
      bounces: 0,
      blockHits: 0,
      fibPrev: 0,
      fibCurr: 1,
      duplicateTimer: dupInterval,
      bombTimer: bombInterval,
      stickyTimer: 0,
      stickyTargetBlockId: null,
      stickyTickAccum: 0,
      stickyLevel: 0,
      laserAngle: (slotIdx * Math.PI) / 2 + 0.4,
      laserTimer: laserInterval,
      laserInterval
    };
  }

  step(dtSec: number): number {
    return this.clock.advance(dtSec, (fixedDt) => {
      this.stepSimulationTick(fixedDt);
    });
  }

  stepTicks(count: number): void {
    const safeCount = Math.max(0, Math.floor(count));
    for (let i = 0; i < safeCount; i += 1) {
      this.stepFixedTick();
    }
  }

  stepFixedTick(): void {
    this.clock.advance(this.clock.dt, (fixedDt) => {
      this.stepSimulationTick(fixedDt);
    });
  }

  getState(): SimState {
    return this.state;
  }

  drainEvents(): TimedEvent<SimEvent>[] {
    return this.ledger.drain();
  }

  allEvents(): readonly TimedEvent<SimEvent>[] {
    return this.ledger.all();
  }

  getAllEvents(): readonly TimedEvent<SimEvent>[] {
    return this.ledger.all();
  }

  getSummary(): RaceSummary | null {
    return this.state.summary;
  }

  private computeEffectiveDamage(ball: BallEntity): number {
    return computeBallEffectiveDamage(ball);
  }

  private applyBounceAbilities(ball: BallEntity, lane: LaneState): void {
    ball.bounces += 1;
    const fused = isFusion(ball);

    if (hasAbility(ball, 'speedy')) {
      const boost = fused ? 30 : 42;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 0) {
        const nextSpeed = Math.min(this.scenario.course.maxBallSpeed, speed + boost);
        const scale = nextSpeed / speed;
        ball.vx *= scale;
        ball.vy *= scale;
      }
    }

    if (hasAbility(ball, 'grower')) {
      const maxRadius = Math.min(lane.viewportWidth * 0.28, 72);
      const radiusGain = fused ? 1.0 : 1.4;
      const dmgGain = fused ? 0.25 : 0.35;
      ball.radius = Math.min(maxRadius, ball.radius + radiusGain);
      ball.baseDamage = Math.min(MAX_BALL_DAMAGE, ball.baseDamage + dmgGain);
      ball.x = clamp(ball.x, ball.radius, Math.max(ball.radius, lane.worldWidth - ball.radius));
      ball.y = clamp(ball.y, ball.radius, Math.max(ball.radius, lane.worldHeight - ball.radius));
    }

    if (hasAbility(ball, 'slammy')) {
      const dmgGain = fused ? 0.75 : 1;
      ball.baseDamage = Math.min(MAX_BALL_DAMAGE, ball.baseDamage + dmgGain);
    }
  }

  private advanceFibonacciIfActive(ball: BallEntity): void {
    if (!hasAbility(ball, 'fibonacci')) {
      return;
    }
    const fused = isFusion(ball);
    if (fused && ball.blockHits % 2 !== 0) {
      return;
    }
    const next = Math.min(MAX_BALL_DAMAGE, ball.fibPrev + ball.fibCurr);
    ball.fibPrev = ball.fibCurr;
    ball.fibCurr = next;
  }

  private damageBlock(
    lane: LaneState,
    block: BlockEntity,
    racerId: string,
    damage: number,
    hitX: number,
    hitY: number,
    emitBlockHitEvent: boolean
  ): boolean {
    if (!block.alive) {
      return false;
    }
    const dealt = Math.min(block.hp, Math.max(1, Math.round(damage)));
    block.hp -= dealt;

    const stats = this.state.stats[racerId];
    if (stats) {
      stats.totalDamage = Math.min(1_000_000_000, stats.totalDamage + dealt);
    }

    if (emitBlockHitEvent) {
      this.hitCombo = Math.min(40, this.hitCombo + 1);
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'block_hit',
        laneIndex: lane.laneIndex,
        racerId,
        blockId: block.id,
        layerIndex: block.layerIndex,
        kind: block.kind,
        x: hitX,
        y: hitY,
        damage: dealt,
        combo: this.hitCombo
      });
    }

    if (block.hp <= 0) {
      block.hp = 0;
      block.alive = false;
      if (stats) {
        stats.blocksBroken += 1;
      }
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'block_break',
        laneIndex: lane.laneIndex,
        racerId,
        blockId: block.id,
        layerIndex: block.layerIndex,
        kind: block.kind,
        color: block.color,
        x: block.x,
        y: block.y,
        width: block.width,
        height: block.height
      });
      return true;
    }
    return false;
  }

  private detachStickyBall(ball: BallEntity, lane: LaneState): void {
    ball.stickyTimer = 0;
    ball.stickyTargetBlockId = null;
    ball.stickyTickAccum = 0;
    const speed = clamp(Math.hypot(ball.vx, ball.vy), 360, this.scenario.course.maxBallSpeed);
    const horizontalDir = this.rng.next() < 0.5 ? -1 : 1;
    const vx = horizontalDir * speed * this.rng.range(0.32, 0.56);
    const vy = Math.sqrt(Math.max(1, speed * speed - vx * vx));
    ball.vx = vx;
    ball.vy = vy;
    ball.y = Math.min(lane.worldHeight - ball.radius, ball.y + 3);
  }

  private stepStickyBall(ball: BallEntity, lane: LaneState, dt: number): boolean {
    if (ball.stickyTimer <= 0) {
      return false;
    }
    const target = lane.blocks.find(
      (b) => b.id === ball.stickyTargetBlockId && b.alive
    );
    if (!target) {
      this.detachStickyBall(ball, lane);
      return false;
    }

    ball.stickyTimer -= dt;
    ball.stickyTickAccum += dt;

    while (ball.stickyTickAccum >= 0.1 && target.alive) {
      ball.stickyTickAccum -= 0.1;
      const dmg = this.computeEffectiveDamage(ball);
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'sticky_tick',
        laneIndex: lane.laneIndex,
        racerId: ball.racerId,
        blockId: target.id,
        x: ball.x,
        y: ball.y,
        damage: dmg
      });
      const broke = this.damageBlock(lane, target, ball.racerId, dmg, ball.x, ball.y, false);
      if (broke) {
        this.detachStickyBall(ball, lane);
        return false;
      }
    }

    if (ball.stickyTimer <= 0) {
      this.detachStickyBall(ball, lane);
    }
    return true;
  }

  private stepBallAbilities(
    ball: BallEntity,
    lane: LaneState,
    dt: number,
    newlyCloned: BallEntity[],
    overflowAppliedRacers: Set<string>
  ): void {
    const fused = isFusion(ball);

    // Duplicator: periodic 2x wave
    if (hasAbility(ball, 'duplicator')) {
      ball.duplicateTimer -= dt;
      if (ball.duplicateTimer <= 0) {
        ball.duplicateTimer = fused ? 7.5 : 6.5;
        const currentTotalInLane = lane.balls.length + newlyCloned.length;
        const availableSlots = Math.max(
          0,
          this.scenario.course.maxBallsPerLane - currentTotalInLane
        );

        if (availableSlots > 0) {
          const speed = Math.hypot(ball.vx, ball.vy) || 480;
          const baseAngle = Math.atan2(ball.vy, ball.vx);
          const spreadAngle = baseAngle + (this.rng.next() < 0.5 ? 1 : -1) * this.rng.range(0.24, 0.52);
          const clone: BallEntity = {
            ...ball,
            id: `ball-${this.nextEntitySeq++}`,
            x: clamp(
              ball.x + Math.cos(spreadAngle) * 6,
              ball.radius,
              Math.max(ball.radius, lane.worldWidth - ball.radius)
            ),
            y: clamp(
              ball.y + Math.sin(spreadAngle) * 6,
              ball.radius,
              Math.max(ball.radius, lane.worldHeight - ball.radius)
            ),
            vx: Math.cos(spreadAngle) * speed,
            vy: Math.sin(spreadAngle) * speed,
            stickyTimer: 0,
            stickyTargetBlockId: null,
            stickyTickAccum: 0,
            duplicateTimer: fused ? 7.5 : 6.5
          };
          newlyCloned.push(clone);
          this.ledger.record(this.state.tick, this.state.elapsedSec, {
            type: 'ball_clone',
            laneIndex: lane.laneIndex,
            racerId: ball.racerId,
            x: clone.x,
            y: clone.y,
            totalBalls: currentTotalInLane + 1
          });
        } else if (!overflowAppliedRacers.has(ball.racerId)) {
          overflowAppliedRacers.add(ball.racerId);
          // Swarm overflow converts into x1.5 damageMultiplier boost once per wave across all active balls of this racer
          for (const existing of lane.balls) {
            if (existing.racerId === ball.racerId) {
              existing.damageMultiplier = Math.min(
                MAX_BALL_DAMAGE,
                existing.damageMultiplier * 1.5
              );
            }
          }
          for (const cloned of newlyCloned) {
            if (cloned.racerId === ball.racerId) {
              cloned.damageMultiplier = Math.min(
                MAX_BALL_DAMAGE,
                cloned.damageMultiplier * 1.5
              );
            }
          }
          this.ledger.record(this.state.tick, this.state.elapsedSec, {
            type: 'swarm_overflow',
            laneIndex: lane.laneIndex,
            racerId: ball.racerId,
            x: ball.x,
            y: ball.y,
            damageMultiplier: ball.damageMultiplier
          });
        }
      }
    }

    // Splodey: periodic gravity bombs
    if (hasAbility(ball, 'splodey')) {
      ball.bombTimer -= dt;
      if (ball.bombTimer <= 0) {
        ball.bombTimer = fused ? 3.2 : 2.6;
        const bombCount = Math.min(4, 1 + Math.floor(ball.bounces / 5));
        const blastRadius = Math.min(150, 62 + ball.bounces * 6);
        const bombDamage = Math.max(4, Math.round(this.computeEffectiveDamage(ball) * 2.2));

        for (let b = 0; b < bombCount; b += 1) {
          const offsetAngle = (b - (bombCount - 1) / 2) * 140;
          const bomb: BombProjectile = {
            id: `bomb-${this.nextEntitySeq++}`,
            racerId: ball.racerId,
            laneIndex: lane.laneIndex,
            x: clamp(ball.x, 12, Math.max(12, lane.worldWidth - 12)),
            y: ball.y,
            vx: offsetAngle + this.rng.range(-45, 45),
            vy: 110 + b * 24,
            radius: 10,
            blastRadius,
            damage: bombDamage,
            color: ABILITY_SPECS.splodey.color,
            alive: true
          };
          lane.bombs.push(bomb);
        }

        this.ledger.record(this.state.tick, this.state.elapsedSec, {
          type: 'bomb_drop',
          laneIndex: lane.laneIndex,
          racerId: ball.racerId,
          x: ball.x,
          y: ball.y
        });
      }
    }

    // Lazer: continuously rotating raycast beam
    if (hasAbility(ball, 'lazer')) {
      ball.laserAngle += 1.8 * dt;
      const floor = fused ? 0.16 : 0.12;
      ball.laserInterval = Math.max(floor, ball.laserInterval - 0.035 * dt);
      ball.laserTimer -= dt;
      if (ball.laserTimer <= 0) {
        ball.laserTimer = ball.laserInterval;
        const dx = Math.cos(ball.laserAngle);
        const dy = Math.sin(ball.laserAngle);
        const hit = raycastBlocks(ball.x, ball.y, dx, dy, 1200, lane.blocks);
        const beamDmg = Math.max(2, Math.round(this.computeEffectiveDamage(ball) * 1.4));
        const endX = hit ? hit.hitX : clamp(ball.x + dx * 600, 0, lane.worldWidth);
        const endY = hit ? hit.hitY : clamp(ball.y + dy * 600, 0, lane.worldHeight);
        const laserColor = ABILITY_SPECS.lazer.color;

        lane.beams.push({
          racerId: ball.racerId,
          laneIndex: lane.laneIndex,
          x1: ball.x,
          y1: ball.y,
          x2: endX,
          y2: endY,
          color: laserColor,
          ttl: 0.11
        });

        if (hit) {
          this.damageBlock(lane, hit.block, ball.racerId, beamDmg, hit.hitX, hit.hitY, false);
          this.ledger.record(this.state.tick, this.state.elapsedSec, {
            type: 'laser_hit',
            laneIndex: lane.laneIndex,
            racerId: ball.racerId,
            x1: ball.x,
            y1: ball.y,
            x2: hit.hitX,
            y2: hit.hitY,
            damage: beamDmg,
            color: laserColor
          });
        }
      }
    }
  }

  private stepBombs(lane: LaneState, dt: number): void {
    const gravity = this.scenario.course.gravity;
    for (const bomb of lane.bombs) {
      if (!bomb.alive) {
        continue;
      }
      bomb.vy += gravity * 0.9 * dt;
      bomb.x += bomb.vx * dt;
      bomb.y += bomb.vy * dt;

      if (bomb.x - bomb.radius < 0) {
        bomb.x = bomb.radius;
        bomb.vx = Math.abs(bomb.vx);
      } else if (bomb.x + bomb.radius > lane.worldWidth) {
        bomb.x = lane.worldWidth - bomb.radius;
        bomb.vx = -Math.abs(bomb.vx);
      }

      let detonated = bomb.y + bomb.radius >= lane.finishY;
      if (!detonated) {
        for (const block of lane.blocks) {
          if (!block.alive) {
            continue;
          }
          if (
            bomb.x + bomb.radius >= block.x &&
            bomb.x - bomb.radius <= block.x + block.width &&
            bomb.y + bomb.radius >= block.y &&
            bomb.y - bomb.radius <= block.y + block.height
          ) {
            detonated = true;
            break;
          }
        }
      }

      if (detonated) {
        bomb.alive = false;
        const rSq = bomb.blastRadius * bomb.blastRadius;
        for (const block of lane.blocks) {
          if (!block.alive) {
            continue;
          }
          const cx = clamp(bomb.x, block.x, block.x + block.width);
          const cy = clamp(bomb.y, block.y, block.y + block.height);
          const dx = bomb.x - cx;
          const dy = bomb.y - cy;
          if (dx * dx + dy * dy <= rSq) {
            this.damageBlock(lane, block, bomb.racerId, bomb.damage, cx, cy, false);
          }
        }
        this.ledger.record(this.state.tick, this.state.elapsedSec, {
          type: 'bomb_explode',
          laneIndex: lane.laneIndex,
          racerId: bomb.racerId,
          x: bomb.x,
          y: bomb.y,
          blastRadius: bomb.blastRadius,
          damage: bomb.damage
        });
      }
    }

    lane.bombs = lane.bombs.filter((b) => b.alive);
  }

  private stepSimulationTick(dt: number): void {
    if (this.state.phase === 'finished') {
      return;
    }

    this.state.tick = this.clock.tick;
    this.state.elapsedSec = this.clock.elapsedSec;

    let winnerByFinish: string | null = null;
    let winnerFinishOverflow = -Infinity;
    const overflowAppliedRacers = new Set<string>();

    for (const lane of this.state.lanes) {
      // Decay beam visual states
      for (const beam of lane.beams) {
        beam.ttl -= dt;
      }
      lane.beams = lane.beams.filter((b) => b.ttl > 0);

      const newlyCloned: BallEntity[] = [];

      for (const ball of lane.balls) {
        this.stepBallAbilities(ball, lane, dt, newlyCloned, overflowAppliedRacers);

        const stillStuck = this.stepStickyBall(ball, lane, dt);
        if (stillStuck) {
          continue;
        }

        const result = stepBallSubstepped(
          ball,
          lane,
          lane.blocks,
          dt,
          this.scenario.course.gravity,
          this.scenario.course.maxBallSpeed,
          this.rng
        );

        for (const wb of result.wallBounces) {
          this.applyBounceAbilities(ball, lane);
          this.ledger.record(this.state.tick, this.state.elapsedSec, {
            type: 'wall_bounce',
            laneIndex: lane.laneIndex,
            racerId: ball.racerId,
            x: wb.x,
            y: wb.y,
            intensity: wb.intensity
          });
        }

        for (const hit of result.blockHits) {
          if (!hit.block.alive) {
            continue;
          }
          ball.blockHits += 1;
          this.applyBounceAbilities(ball, lane);

          const dmg = this.computeEffectiveDamage(ball);
          this.advanceFibonacciIfActive(ball);
          const broke = this.damageBlock(
            lane,
            hit.block,
            ball.racerId,
            dmg,
            hit.hitX,
            hit.hitY,
            true
          );

          if (!broke && hasAbility(ball, 'sticky') && ball.stickyTimer <= 0) {
            ball.stickyLevel += 1;
            ball.stickyTimer = Math.min(1.1, 0.28 + ball.stickyLevel * 0.08);
            ball.stickyTargetBlockId = hit.block.id;
            ball.stickyTickAccum = 0;
            this.ledger.record(this.state.tick, this.state.elapsedSec, {
              type: 'sticky_attach',
              laneIndex: lane.laneIndex,
              racerId: ball.racerId,
              blockId: hit.block.id,
              x: ball.x,
              y: ball.y,
              stickyLevel: ball.stickyLevel
            });
            break;
          }
        }
      }

      if (newlyCloned.length > 0) {
        lane.balls.push(...newlyCloned);
      }

      if (this.scenario.course.ballCollisions && lane.balls.length > 1) {
        resolveBallToBallCollisions(lane.balls, lane, this.scenario.course.maxBallSpeed);
      }

      this.stepBombs(lane, dt);

      // Update camera smoothly toward deepest active ball
      let deepestInLane = 0;
      for (const ball of lane.balls) {
        const reachY = ball.y + ball.radius;
        if (reachY > deepestInLane) {
          deepestInLane = reachY;
        }
        const racerStats = this.state.stats[ball.racerId];
        if (racerStats && reachY > racerStats.maxY) {
          racerStats.maxY = reachY;
          racerStats.progress = clamp(reachY / Math.max(1, lane.finishY), 0, 1);
        }
        if (reachY >= lane.finishY) {
          const overflow = reachY - lane.finishY;
          const isDeeper = overflow > winnerFinishOverflow + 1e-6;
          const isTiedEarlierRacer =
            Math.abs(overflow - winnerFinishOverflow) <= 1e-6 &&
            winnerByFinish !== null &&
            (this.racerOrder.get(ball.racerId) ?? 0) < (this.racerOrder.get(winnerByFinish) ?? 0);
          if (winnerByFinish === null || isDeeper || isTiedEarlierRacer) {
            winnerByFinish = ball.racerId;
            winnerFinishOverflow = overflow;
          }
        }
      }

      const maxCam = Math.max(0, lane.worldHeight - lane.viewportHeight);
      if (maxCam > 0) {
        const targetCam = clamp(deepestInLane - lane.viewportHeight * 0.45, 0, maxCam);
        lane.cameraY += (targetCam - lane.cameraY) * Math.min(1, dt * 8);
      } else {
        lane.cameraY = 0;
      }
    }

    // Refresh live per-racer stats
    for (const racer of this.scenario.racers) {
      const stats = this.state.stats[racer.id];
      if (!stats) {
        continue;
      }
      stats.activeBalls = 0;
      stats.bounces = 0;
      let maxDamage = 0;
      for (const lane of this.state.lanes) {
        for (const ball of lane.balls) {
          if (ball.racerId === racer.id) {
            stats.activeBalls += 1;
            stats.bounces += ball.bounces;
            const d = this.computeEffectiveDamage(ball);
            if (d > maxDamage) {
              maxDamage = d;
            }
          }
        }
      }
      if (maxDamage > 0) {
        stats.currentDamage = maxDamage;
      }
    }

    if (winnerByFinish) {
      this.finishRace(winnerByFinish, 'finish_line');
      return;
    }

    if (this.state.elapsedSec >= this.scenario.course.maxDurationSec) {
      const rankings = this.buildRankings();
      const top = rankings[0];
      this.finishRace(top ? top.racerId : this.scenario.racers[0]!.id, 'timeout');
    }
  }

  private buildRankings(): RacerStats[] {
    const list = Object.values(this.state.stats).map((s) => ({ ...s }));
    list.sort((a, b) => {
      if (Math.abs(b.progress - a.progress) > 1e-6) {
        return b.progress - a.progress;
      }
      if (b.totalDamage !== a.totalDamage) {
        return b.totalDamage - a.totalDamage;
      }
      return (this.racerOrder.get(a.racerId) ?? 0) - (this.racerOrder.get(b.racerId) ?? 0);
    });
    return list;
  }

  private finishRace(
    winnerId: string,
    finishReason: 'finish_line' | 'timeout'
  ): void {
    this.state.phase = 'finished';
    this.state.winnerId = winnerId;

    const winnerStats = this.state.stats[winnerId];
    if (winnerStats && finishReason === 'finish_line') {
      winnerStats.progress = 1;
    }

    const rankings = this.buildRankings();
    const winnerLabel = winnerStats?.label ?? winnerId;

    const summary: RaceSummary = {
      winnerId,
      winnerLabel,
      finishReason,
      durationSec: this.state.elapsedSec,
      ticks: this.state.tick,
      rankings
    };
    this.state.summary = summary;

    this.ledger.record(this.state.tick, this.state.elapsedSec, {
      type: 'race_finish',
      winnerId,
      winnerLabel,
      finishReason,
      durationSec: this.state.elapsedSec
    });
  }
}
