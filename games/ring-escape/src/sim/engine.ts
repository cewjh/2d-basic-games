import {
  createRng,
  EventLedger,
  FixedStepClock,
  resolveHpDisplayMode,
  type SeededRng,
  type TimedEvent
} from '@games/core';
import {
  clampBallSpeed,
  computeGapChord,
  resolveBallToBallCollisions,
  stepBallSingleSubstep
} from './physics';
import { buildRings, stepRings } from './rings';
import { cloneScenario, normalizeScenario } from './scenario';
import {
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  DEFAULT_BALL_RADIUS,
  MAX_BALL_RADIUS,
  MIN_INNER_RADIUS,
  SIM_HZ,
  type BallEntity,
  type FinishReason,
  type MatchSummary,
  type RacerRanking,
  type RacerStats,
  type RingEntity,
  type ScenarioConfig,
  type SimEvent,
  type SimPhase,
  type SimState
} from './types';

export class RingEscapeEngine {
  private scenario: ScenarioConfig;
  private rng!: SeededRng;
  private readonly clock = new FixedStepClock({ hz: SIM_HZ, maxSubSteps: 8 });
  private readonly ledger = new EventLedger<SimEvent>();

  private rings: RingEntity[] = [];
  private balls: BallEntity[] = [];
  private stats: Record<string, RacerStats> = {};
  private phase: SimPhase = 'running';
  private summary: MatchSummary | null = null;
  private nextBallId = 1;

  constructor(scenario: ScenarioConfig) {
    const normalized = normalizeScenario(scenario);
    this.scenario = normalized.ok ? normalized.scenario : cloneScenario(scenario);
    this.reset();
  }

  reset(nextScenario?: ScenarioConfig): void {
    if (nextScenario) {
      const normalized = normalizeScenario(nextScenario);
      this.scenario = normalized.ok ? normalized.scenario : cloneScenario(nextScenario);
    }

    this.clock.reset();
    this.ledger.clear();
    this.rng = createRng(this.scenario.seed);
    this.rings = buildRings(this.scenario.rules, this.rng);
    this.balls = [];
    this.stats = {};
    this.phase = 'running';
    this.summary = null;
    this.nextBallId = 1;

    const innerRing = this.rings[0]!;
    const racerCount = this.scenario.racers.length;
    const spawnOrbit =
      racerCount === 1 ? Math.min(26, innerRing.radius * 0.18) : Math.min(innerRing.radius * 0.42, 66);
    const startAngle = this.rng.range(0, Math.PI * 2);

    for (let i = 0; i < racerCount; i += 1) {
      const cfg = this.scenario.racers[i]!;
      const radius = cfg.radius ?? DEFAULT_BALL_RADIUS;
      const angle = startAngle + (i / racerCount) * Math.PI * 2;
      const x = ARENA_CENTER_X + Math.cos(angle) * spawnOrbit;
      const y = ARENA_CENTER_Y + Math.sin(angle) * spawnOrbit - 12;

      const launchAngle = angle + this.rng.range(0.45, 0.95);
      const launchSpeed = this.rng.range(310, 420);

      const ball: BallEntity = {
        id: this.nextBallId++,
        racerId: cfg.id,
        label: cfg.label,
        color: cfg.color,
        accentColor: cfg.accentColor,
        avatarUrl: cfg.avatarUrl,
        hpDisplay: resolveHpDisplayMode(cfg),
        x,
        y,
        vx: Math.cos(launchAngle) * launchSpeed,
        vy: Math.sin(launchAngle) * launchSpeed - 90,
        radius,
        active: true,
        escaped: false,
        eliminated: false,
        ringsCleared: 0,
        bounces: 0,
        hitFlash: 0,
        isClone: false
      };

      this.balls.push(ball);
      this.stats[cfg.id] = {
        racerId: cfg.id,
        label: cfg.label,
        color: cfg.color,
        ringsCleared: 0,
        bounces: 0,
        activeBallCount: 1,
        escaped: false,
        eliminated: false,
        finishTimeSec: null,
        survivedSec: 0,
        maxDistance: Math.hypot(x - ARENA_CENTER_X, y - ARENA_CENTER_Y)
      };
    }
  }

  step(dtSec: number): number {
    if (this.phase === 'finished') {
      return 0;
    }
    return this.clock.advance(dtSec, () => {
      this.stepFixedTick();
    });
  }

  stepTicks(count: number): void {
    const safeCount = Math.max(0, Math.floor(count));
    for (let i = 0; i < safeCount; i += 1) {
      if (this.phase === 'finished') {
        break;
      }
      this.clock.advance(this.clock.dt, () => {
        this.stepFixedTick();
      });
    }
  }

  private isFinished(): boolean {
    return this.phase === 'finished';
  }

  private stepFixedTick(): void {
    if (this.isFinished()) {
      return;
    }

    const dt = this.clock.dt;
    const tick = this.clock.tick;
    const timeSec = this.clock.elapsedSec;
    const rules = this.scenario.rules;

    let maxEstSpeed = 0;
    let minBallRadius = MAX_BALL_RADIUS;
    let maxActiveRadius = DEFAULT_BALL_RADIUS;
    let hasActiveBall = false;

    for (const ball of this.balls) {
      if (!ball.active) {
        continue;
      }
      hasActiveBall = true;
      const spd = Math.hypot(ball.vx, ball.vy) + rules.gravity * dt;
      if (spd > maxEstSpeed) {
        maxEstSpeed = spd;
      }
      if (ball.radius < minBallRadius) {
        minBallRadius = ball.radius;
      }
      if (ball.radius > maxActiveRadius) {
        maxActiveRadius = ball.radius;
      }
    }

    const maxDisp = Math.max(3, Math.min(minBallRadius * 0.4, rules.ringThickness * 0.45));
    const substeps = hasActiveBall
      ? Math.max(1, Math.min(32, Math.ceil((maxEstSpeed * dt) / maxDisp)))
      : 1;
    const subDt = dt / substeps;

    const minAllowedInner = Math.max(MIN_INNER_RADIUS, maxActiveRadius * 2.4 + 28);

    for (let s = 0; s < substeps; s += 1) {
      if (this.isFinished()) {
        break;
      }

      stepRings(this.rings, subDt, rules, minAllowedInner);

      if (this.scenario.bounceRule === 'grow' && rules.shrinkRings) {
        const activeRing = this.rings.find((r) => !r.broken) ?? this.rings[this.rings.length - 1];
        if (activeRing) {
          const cap = Math.min(MAX_BALL_RADIUS, computeGapChord(activeRing) * 0.44);
          for (const ball of this.balls) {
            if (!ball.active) {
              continue;
            }
            const baseR =
              this.scenario.racers.find((r) => r.id === ball.racerId)?.radius ?? DEFAULT_BALL_RADIUS;
            const effectiveCap = Math.max(baseR, cap);
            if (ball.radius > effectiveCap) {
              ball.radius = Number(effectiveCap.toFixed(2));
            }
          }
        }
      }

      const currentBalls = this.balls.slice();
      for (const ball of currentBalls) {
        if (!ball.active || this.isFinished()) {
          continue;
        }

        const outcome = stepBallSingleSubstep(
          ball,
          this.rings,
          subDt,
          ARENA_CENTER_X,
          ARENA_CENTER_Y,
          rules,
          this.rng
        );

        for (const ev of outcome.events) {
          this.ledger.record(tick, timeSec, ev);
          if (ev.type === 'ring_bounce' || ev.type === 'lip_bounce') {
            this.handleBounceRule(ball, tick, timeSec);
          }
        }

        for (const ringId of outcome.crossedRingIds) {
          if (this.isFinished()) {
            break;
          }
          const ring = this.rings.find((r) => r.id === ringId);
          if (!ring) {
            continue;
          }
          this.handleRingCrossed(ball, ring, tick, timeSec);
        }
      }

      if (rules.ballCollisions && !this.isFinished()) {
        const collideEvents = resolveBallToBallCollisions(
          this.balls,
          rules.restitution,
          rules.maxBallSpeed
        );
        for (const ev of collideEvents) {
          this.ledger.record(tick, timeSec, ev);
        }
      }
    }

    this.refreshRacerStats(timeSec);

    if (!this.isFinished() && timeSec >= rules.maxDurationSec) {
      this.finishMatch('timeout', null, tick, timeSec);
    }
  }

  private handleBounceRule(ball: BallEntity, tick: number, timeSec: number): void {
    const rules = this.scenario.rules;
    const stat = this.stats[ball.racerId];
    if (stat) {
      stat.bounces += 1;
    }

    switch (this.scenario.bounceRule) {
      case 'grow': {
        const activeRing = this.rings.find((r) => !r.broken) ?? this.rings[this.rings.length - 1];
        if (activeRing) {
          const gapChord = computeGapChord(activeRing);
          const cap = Math.min(MAX_BALL_RADIUS, gapChord * 0.44);
          if (ball.radius < cap) {
            ball.radius = Math.min(cap, Number((ball.radius + 1.2).toFixed(2)));
          }
        }
        break;
      }
      case 'turbo': {
        const speed = Math.hypot(ball.vx, ball.vy);
        if (speed > 1e-6) {
          const nextSpeed = Math.min(rules.maxBallSpeed, speed + 35);
          const scale = nextSpeed / speed;
          ball.vx *= scale;
          ball.vy *= scale;
        }
        break;
      }
      case 'split': {
        if (
          this.scenario.mode === 'elimination' &&
          ball.bounces > 0 &&
          ball.bounces % 6 === 0
        ) {
          this.spawnSplitCloneOrBoost(ball, tick, timeSec);
        }
        break;
      }
      case 'classic':
      default:
        break;
    }
  }

  private handleRingCrossed(
    ball: BallEntity,
    ring: RingEntity,
    tick: number,
    timeSec: number
  ): void {
    const stat = this.stats[ball.racerId];

    if (this.scenario.mode === 'elimination') {
      const outermostIndex = this.rings.length - 1;
      if (ring.index < outermostIndex) {
        return;
      }

      ball.active = false;
      ball.eliminated = true;
      this.ledger.record(tick, timeSec, {
        type: 'ball_eliminated',
        ballId: ball.id,
        racerId: ball.racerId,
        x: ball.x,
        y: ball.y,
        color: ball.color
      });

      this.refreshRacerStats(timeSec);

      const aliveRacerIds = new Set<string>();
      for (const b of this.balls) {
        if (b.active) {
          aliveRacerIds.add(b.racerId);
        }
      }

      if (aliveRacerIds.size <= 1) {
        const survivorId = aliveRacerIds.size === 1 ? Array.from(aliveRacerIds)[0]! : ball.racerId;
        this.finishMatch('last_survivor', survivorId, tick, timeSec);
      }
      return;
    }

    // 'escape' or 'race': shatter unbroken ring on first outward crossing
    if (ring.broken) {
      return;
    }

    ring.broken = true;
    ball.ringsCleared += 1;
    if (stat) {
      stat.ringsCleared += 1;
    }

    this.ledger.record(tick, timeSec, {
      type: 'ring_break',
      ballId: ball.id,
      racerId: ball.racerId,
      ringId: ring.id,
      ringIndex: ring.index,
      ringRadius: ring.radius,
      gapAngle: ring.gapAngle,
      gapWidthRad: ring.gapWidthRad,
      oppositeGap: ring.oppositeGap,
      color: ball.color
    });

    if (this.scenario.bounceRule === 'split' && ring.index < this.rings.length - 1) {
      this.spawnSplitCloneOrBoost(ball, tick, timeSec);
    }

    if (ring.index === this.rings.length - 1) {
      ball.escaped = true;
      if (stat) {
        stat.escaped = true;
        stat.finishTimeSec = timeSec;
      }
      this.finishMatch('escaped', ball.racerId, tick, timeSec);
    }
  }

  private spawnSplitCloneOrBoost(parent: BallEntity, tick: number, timeSec: number): void {
    const rules = this.scenario.rules;
    const activeCount = this.balls.filter((b) => b.active).length;

    if (activeCount >= rules.maxBalls) {
      for (const b of this.balls) {
        if (b.active && b.racerId === parent.racerId) {
          b.vx *= 1.12;
          b.vy *= 1.12;
          clampBallSpeed(b, rules.maxBallSpeed);
        }
      }
      this.ledger.record(tick, timeSec, {
        type: 'swarm_boost',
        racerId: parent.racerId,
        x: parent.x,
        y: parent.y,
        color: parent.color
      });
      return;
    }

    const baseAngle = Math.atan2(parent.vy, parent.vx);
    const speed = Math.max(280, Math.hypot(parent.vx, parent.vy));
    const spread = 16 * (Math.PI / 180);
    const sign = this.nextBallId % 2 === 0 ? 1 : -1;

    // Deflect parent slightly in opposite direction for clean divergence
    const pAngle = baseAngle - sign * spread * 0.5;
    parent.vx = Math.cos(pAngle) * speed;
    parent.vy = Math.sin(pAngle) * speed;

    const cAngle = baseAngle + sign * spread;
    const childRadius = Math.max(12, parent.radius * 0.96);
    const child: BallEntity = {
      id: this.nextBallId++,
      racerId: parent.racerId,
      label: parent.label,
      color: parent.color,
      accentColor: parent.accentColor,
      avatarUrl: parent.avatarUrl,
      hpDisplay: parent.hpDisplay,
      x: parent.x + Math.cos(cAngle) * (childRadius * 0.6),
      y: parent.y + Math.sin(cAngle) * (childRadius * 0.6),
      vx: Math.cos(cAngle) * speed,
      vy: Math.sin(cAngle) * speed,
      radius: childRadius,
      active: true,
      escaped: false,
      eliminated: false,
      ringsCleared: parent.ringsCleared,
      bounces: 0,
      hitFlash: 0.8,
      isClone: true
    };

    this.balls.push(child);
    this.ledger.record(tick, timeSec, {
      type: 'ball_split',
      parentBallId: parent.id,
      childBallId: child.id,
      racerId: parent.racerId,
      x: child.x,
      y: child.y,
      color: child.color
    });
  }

  private refreshRacerStats(timeSec: number): void {
    for (const stat of Object.values(this.stats)) {
      stat.activeBallCount = 0;
    }

    for (const ball of this.balls) {
      const stat = this.stats[ball.racerId];
      if (!stat) {
        continue;
      }
      if (ball.active) {
        stat.activeBallCount += 1;
        stat.survivedSec = timeSec;
      }
      const dist = Math.hypot(ball.x - ARENA_CENTER_X, ball.y - ARENA_CENTER_Y);
      if (dist > stat.maxDistance) {
        stat.maxDistance = dist;
      }
    }

    for (const stat of Object.values(this.stats)) {
      stat.eliminated = stat.activeBallCount === 0 && !stat.escaped;
    }
  }

  private buildRankings(): RacerRanking[] {
    const list = Object.values(this.stats).map((s) => ({
      racerId: s.racerId,
      label: s.label,
      color: s.color,
      ringsCleared: s.ringsCleared,
      bounces: s.bounces,
      escaped: s.escaped,
      eliminated: s.eliminated,
      survivedSec: Number(s.survivedSec.toFixed(2)),
      maxDistance: s.maxDistance,
      finishTimeSec: s.finishTimeSec
    }));

    list.sort((a, b) => {
      if (this.scenario.mode === 'elimination') {
        if (a.eliminated !== b.eliminated) {
          return a.eliminated ? 1 : -1;
        }
        if (Math.abs(b.survivedSec - a.survivedSec) > 1e-4) {
          return b.survivedSec - a.survivedSec;
        }
        if (b.bounces !== a.bounces) {
          return b.bounces - a.bounces;
        }
        return a.racerId.localeCompare(b.racerId);
      }

      if (a.escaped !== b.escaped) {
        return a.escaped ? -1 : 1;
      }
      if (a.finishTimeSec !== null && b.finishTimeSec !== null) {
        return a.finishTimeSec - b.finishTimeSec;
      }
      if (b.ringsCleared !== a.ringsCleared) {
        return b.ringsCleared - a.ringsCleared;
      }
      if (Math.abs(b.maxDistance - a.maxDistance) > 1e-3) {
        return b.maxDistance - a.maxDistance;
      }
      return a.racerId.localeCompare(b.racerId);
    });

    return list.map((item) => ({
      racerId: item.racerId,
      label: item.label,
      color: item.color,
      ringsCleared: item.ringsCleared,
      bounces: item.bounces,
      escaped: item.escaped,
      eliminated: item.eliminated,
      survivedSec: item.survivedSec
    }));
  }

  private finishMatch(
    reason: FinishReason,
    explicitWinnerId: string | null,
    tick: number,
    timeSec: number
  ): void {
    if (this.phase === 'finished') {
      return;
    }

    this.phase = 'finished';
    this.refreshRacerStats(timeSec);

    const rankings = this.buildRankings();
    const resolvedWinnerId = explicitWinnerId ?? rankings[0]?.racerId ?? null;
    const winnerStat = resolvedWinnerId ? this.stats[resolvedWinnerId] : undefined;
    const winnerLabel = winnerStat?.label ?? rankings[0]?.label ?? 'Berabere';

    this.summary = {
      winnerId: resolvedWinnerId,
      winnerLabel,
      finishReason: reason,
      durationSec: Number(timeSec.toFixed(2)),
      rankings
    };

    this.ledger.record(tick, timeSec, {
      type: 'match_end',
      winnerId: resolvedWinnerId,
      winnerLabel,
      finishReason: reason
    });
  }

  getState(): SimState {
    const ringsRemaining = this.rings.reduce((acc, r) => (r.broken ? acc : acc + 1), 0);
    return {
      tick: this.clock.tick,
      elapsedSec: this.clock.elapsedSec,
      phase: this.phase,
      mode: this.scenario.mode,
      bounceRule: this.scenario.bounceRule,
      melodyId: this.scenario.melodyId,
      timbre: this.scenario.timbre,
      themeId: this.scenario.themeId,
      centerX: ARENA_CENTER_X,
      centerY: ARENA_CENTER_Y,
      ringsTotal: this.rings.length,
      ringsRemaining,
      rings: this.rings,
      balls: this.balls,
      stats: this.stats,
      summary: this.summary
    };
  }

  drainEvents(): TimedEvent<SimEvent>[] {
    return this.ledger.drain();
  }

  allEvents(): readonly TimedEvent<SimEvent>[] {
    return this.ledger.all();
  }

  getSummary(): MatchSummary | null {
    return this.summary;
  }
}
