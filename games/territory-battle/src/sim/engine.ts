import { createRng, EventLedger, FixedStepClock, resolveHpDisplayMode, type SeededRng, type TimedEvent } from '@games/core';
import {
  captureRadius,
  cellToWorldCenter,
  clearWallSafeZone,
  computeTeamAngle,
  countTeamCells,
  createGrid,
  getCell
} from './grid';
import {
  normalizeVelocityWithAntiAxisLock,
  stepBallOnGrid,
  stepProjectileOnGrid,
  stepRpsUnits,
  stepSwarmUnits
} from './physics';
import { cloneScenario, isUnitArenaMode, normalizeScenario } from './scenario';
import { SpatialHashGrid } from './spatialHash';
import {
  ANTI_HOARD_AMMO_THRESHOLD,
  ANTI_HOARD_MULTIPLIER_LIMIT,
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  CELL_WALL,
  MAX_BALLS,
  MAX_PROJECTILES,
  MAX_STORED_AMMO,
  SIM_HZ,
  type BallEntity,
  type CoreEntity,
  type FinishReason,
  type MatchSummary,
  type PowerupEntity,
  type PowerupKind,
  type ProjectileEntity,
  type RpsUnitEntity,
  type ScenarioConfig,
  type SimEvent,
  type SimState,
  type TeamConfig,
  type TeamStats,
  type TerritoryGridState,
  type TurretEntity,
  type WheelEntity,
  type WheelSector
} from './types';

const WHEEL_SECTORS: readonly WheelSector[] = [
  'x2',
  'x2',
  'add3',
  'release',
  'x2',
  'bomb'
];

const POWERUP_KINDS: readonly PowerupKind[] = ['bomb', 'split', 'pierce', 'giant'];

const WHEEL_SPIN_PERIOD_SEC = 1.45;
const TURRET_FIRE_INTERVAL_SEC = 0.045;
const POWERUP_RADIUS = 24;

interface CornerAnchor {
  x: number;
  y: number;
  sweepCenterRad: number;
  sweepAmplitudeRad: number;
}

function computeTeamCornerAnchors(
  grid: TerritoryGridState,
  teams: readonly TeamConfig[]
): CornerAnchor[] {
  const inset = 56;
  const minBoundX = ARENA_X + inset;
  const maxBoundX = ARENA_X + ARENA_SIZE - inset;
  const minBoundY = ARENA_Y + inset;
  const maxBoundY = ARENA_Y + ARENA_SIZE - inset;
  const centerX = ARENA_X + ARENA_SIZE * 0.5;
  const centerY = ARENA_Y + ARENA_SIZE * 0.5;
  const radiusFallback = ARENA_SIZE * 0.45;

  return teams.map((team, idx) => {
    const fallbackAngle = computeTeamAngle(idx, teams.length);
    const dirX = Math.cos(fallbackAngle);
    const dirY = Math.sin(fallbackAngle);

    let bestX = Math.max(minBoundX, Math.min(maxBoundX, centerX + dirX * radiusFallback));
    let bestY = Math.max(minBoundY, Math.min(maxBoundY, centerY + dirY * radiusFallback));
    let bestScore = -Infinity;

    for (let row = 0; row < grid.size; row += 1) {
      for (let col = 0; col < grid.size; col += 1) {
        if (getCell(grid, col, row) !== team.slot) continue;
        const pos = cellToWorldCenter(grid, col, row);
        const dx = pos.x - centerX;
        const dy = pos.y - centerY;
        const cornerWeight = Math.abs(dx) + Math.abs(dy) + Math.hypot(dx, dy) * 0.5;
        const angleBias =
          (dx * dirX + dy * dirY) * 0.15 + (idx % 2 === 1 ? dy * 0.02 : -dy * 0.02);
        const score = cornerWeight + angleBias;
        if (score > bestScore) {
          bestScore = score;
          bestX = pos.x;
          bestY = pos.y;
        }
      }
    }

    const x = Math.max(minBoundX, Math.min(maxBoundX, bestX));
    const y = Math.max(minBoundY, Math.min(maxBoundY, bestY));
    return {
      x,
      y,
      sweepCenterRad: Math.atan2(centerY - y, centerX - x),
      sweepAmplitudeRad: Math.PI * 0.39
    };
  });
}

function getWheelDockPosition(
  anchor: CornerAnchor,
  idx: number,
  teamCount: number
): { x: number; y: number } {
  const centerX = ARENA_X + ARENA_SIZE * 0.5;
  const centerY = ARENA_Y + ARENA_SIZE * 0.5;
  if (teamCount <= 2) {
    return { x: 540, y: anchor.y < centerY ? 288 : 1472 };
  }
  if (teamCount === 3) {
    const docks = [
      { x: 280, y: 288 },
      { x: 800, y: 288 },
      { x: 540, y: 1472 }
    ];
    return docks[idx] ?? { x: 540, y: 1472 };
  }
  return {
    x: anchor.x < centerX ? 280 : 800,
    y: anchor.y < centerY ? 288 : 1472
  };
}

function computeBallRadius(grid: TerritoryGridState): number {
  return Math.max(12, Math.min(24, grid.cellSize * 0.62));
}

export class TerritoryBattleEngine {
  private scenario: ScenarioConfig;
  private rng: SeededRng;
  private readonly clock = new FixedStepClock({ hz: SIM_HZ, maxSubSteps: 16 });
  private readonly ledger = new EventLedger<SimEvent>();
  private readonly rpsSpatialHash = new SpatialHashGrid<RpsUnitEntity>(72);
  private state!: SimState;
  private entityCounter = 0;
  private powerupSpawnTimer = 0;
  private initialShareById: Record<string, number> = {};

  constructor(initialScenario: ScenarioConfig) {
    const normalized = normalizeScenario(initialScenario);
    this.scenario = normalized.ok ? normalized.scenario : cloneScenario(initialScenario);
    this.rng = createRng(this.scenario.seed);
    this.initWorld();
  }

  reset(nextScenario?: ScenarioConfig): void {
    if (nextScenario) {
      const normalized = normalizeScenario(nextScenario);
      this.scenario = normalized.ok ? normalized.scenario : cloneScenario(nextScenario);
    }
    this.clock.reset();
    this.ledger.clear();
    this.rng = createRng(this.scenario.seed);
    this.entityCounter = 0;
    this.initWorld();
  }

  private nextId(prefix: string): string {
    this.entityCounter += 1;
    return `${prefix}-${this.entityCounter}`;
  }

  private initWorld(): void {
    const s = this.scenario;
    const organicSeed = s.gameMode === 'swarm-clash' ? s.seed : undefined;
    const grid = createGrid(s.rules.gridSize, s.rules.mapLayout, s.teams.length, organicSeed);
    const teams = s.teams.map((t) => ({ ...t }));
    const cornerAnchors = computeTeamCornerAnchors(grid, teams);
    const stats: Record<string, TeamStats> = {};

    for (const team of teams) {
      stats[team.id] = {
        teamId: team.id,
        teamSlot: team.slot,
        label: team.label,
        color: team.color,
        emblem: team.emblem,
        cellCount: 0,
        sharePct: 0,
        captures: 0,
        unitCount: 0,
        coreHp: s.rules.capitalCores ? s.rules.coreHp : 0,
        coreMaxHp: s.rules.capitalCores ? s.rules.coreHp : 0,
        alive: true
      };
    }

    const balls: BallEntity[] = [];
    const projectiles: ProjectileEntity[] = [];
    const cores: CoreEntity[] = [];
    const turrets: TurretEntity[] = [];
    const wheels: WheelEntity[] = [];
    const powerups: PowerupEntity[] = [];
    const rpsUnits: RpsUnitEntity[] = [];

    // Capital cores (mandatory in cannon-wheel, optional in pong-wars)
    if (s.gameMode === 'cannon-wheel' || (s.gameMode === 'pong-wars' && s.rules.capitalCores)) {
      for (let i = 0; i < teams.length; i += 1) {
        const team = teams[i]!;
        const anchor = cornerAnchors[i]!;
        clearWallSafeZone(grid, anchor.x, anchor.y, 2.1, team.slot);
        cores.push({
          teamId: team.id,
          teamSlot: team.slot,
          label: team.label,
          color: team.color,
          accentColor: team.accentColor,
          avatarUrl: team.avatarUrl,
          hpDisplay: resolveHpDisplayMode(team),
          emblem: team.emblem,
          x: anchor.x,
          y: anchor.y,
          radius: 28,
          hp: s.rules.coreHp,
          maxHp: s.rules.coreHp,
          alive: true,
          hitFlash: 0
        });
      }
    }

    if (s.gameMode === 'pong-wars') {
      const baseRadius = computeBallRadius(grid);
      for (const team of teams) {
        const ownedCoords = this.collectOwnedSpawnCoords(grid, team.slot, baseRadius + 4);
        for (let b = 0; b < s.rules.ballsPerTeam && balls.length < MAX_BALLS; b += 1) {
          const spawn =
            ownedCoords.length > 0
              ? ownedCoords[(b * 7 + this.rng.int(0, ownedCoords.length - 1)) % ownedCoords.length]!
              : {
                  x: ARENA_X + ARENA_SIZE * 0.5,
                  y: ARENA_Y + ARENA_SIZE * 0.5
                };
          const angle = this.rng.range(0, Math.PI * 2);
          const v = normalizeVelocityWithAntiAxisLock(
            Math.cos(angle),
            Math.sin(angle),
            s.rules.ballSpeed,
            this.rng
          );
          balls.push({
            id: this.nextId('ball'),
            teamId: team.id,
            teamSlot: team.slot,
            label: team.label,
            color: team.color,
            accentColor: team.accentColor,
            avatarUrl: team.avatarUrl,
            hpDisplay: resolveHpDisplayMode(team),
            emblem: team.emblem,
            x: spawn.x,
            y: spawn.y,
            vx: v.vx,
            vy: v.vy,
            radius: baseRadius,
            baseRadius,
            baseSpeed: s.rules.ballSpeed,
            pierceTimer: 0,
            giantTimer: 0,
            trail: []
          });
        }
      }
    } else if (s.gameMode === 'cannon-wheel') {
      for (let i = 0; i < teams.length; i += 1) {
        const team = teams[i]!;
        const anchor = cornerAnchors[i]!;
        const dock = getWheelDockPosition(anchor, i, teams.length);
        turrets.push({
          teamId: team.id,
          teamSlot: team.slot,
          color: team.color,
          x: anchor.x,
          y: anchor.y,
          angleRad: anchor.sweepCenterRad,
          sweepCenterRad: anchor.sweepCenterRad,
          sweepAmplitudeRad: anchor.sweepAmplitudeRad,
          sweepPhase: this.rng.range(0, Math.PI * 2),
          fireCooldown: 0
        });
        wheels.push({
          teamId: team.id,
          teamSlot: team.slot,
          color: team.color,
          x: dock.x,
          y: dock.y,
          radius: 74,
          angleDeg: this.rng.range(0, 360),
          spinSpeedDeg: s.rules.wheelSpeedDeg * (i % 2 === 0 ? 1 : -1),
          sectors: WHEEL_SECTORS,
          storedAmmo: 3,
          queuedSalvo: 0,
          consecutiveMultipliers: 0,
          spinTimerSec: 0.45 + i * 0.14,
          spinPeriodSec: WHEEL_SPIN_PERIOD_SEC,
          lastSector: null,
          flashTimer: 0,
          forcedRelease: false,
          alive: true
        });
      }
    } else if (isUnitArenaMode(s.gameMode)) {
      const unitRadius = 19;
      const startHp = s.gameMode === 'swarm-clash' ? s.rules.unitHp : 1;
      for (const team of teams) {
        const ownedCoords = this.collectOwnedSpawnCoords(grid, team.slot, unitRadius + 6);
        for (let u = 0; u < s.rules.unitsPerTeam; u += 1) {
          const base =
            ownedCoords.length > 0
              ? ownedCoords[(u * 5 + this.rng.int(0, ownedCoords.length - 1)) % ownedCoords.length]!
              : {
                  x: ARENA_X + this.rng.range(60, ARENA_SIZE - 60),
                  y: ARENA_Y + this.rng.range(60, ARENA_SIZE - 60)
                };
          const jitterX = this.rng.range(-grid.cellSize * 0.25, grid.cellSize * 0.25);
          const jitterY = this.rng.range(-grid.cellSize * 0.25, grid.cellSize * 0.25);
          const angle = this.rng.range(0, Math.PI * 2);
          rpsUnits.push({
            id: this.nextId('rps'),
            teamId: team.id,
            teamSlot: team.slot,
            color: team.color,
            accentColor: team.accentColor,
            avatarUrl: team.avatarUrl,
            emblem: team.emblem,
            x: Math.max(ARENA_X + 22, Math.min(ARENA_X + ARENA_SIZE - 22, base.x + jitterX)),
            y: Math.max(ARENA_Y + 22, Math.min(ARENA_Y + ARENA_SIZE - 22, base.y + jitterY)),
            vx: Math.cos(angle) * s.rules.unitSpeed,
            vy: Math.sin(angle) * s.rules.unitSpeed,
            radius: unitRadius,
            convertFlash: 0,
            convertCooldown: 0,
            hp: startHp,
            maxHp: startHp,
            hitFlash: 0
          });
        }
      }
    }

    this.powerupSpawnTimer = s.rules.powerupIntervalSec * 0.65;

    this.state = {
      tick: 0,
      elapsedSec: 0,
      phase: 'running',
      scenarioId: s.id,
      gameMode: s.gameMode,
      themeId: s.themeId,
      showEyes: s.rules.showEyes,
      dominationPct: s.rules.dominationPct,
      effectiveDominationPct: s.rules.dominationPct,
      maxDurationSec: s.rules.maxDurationSec,
      unitHp: s.rules.unitHp,
      rpsRule: s.rules.rpsRule,
      endgameSurge: false,
      grid,
      teams,
      balls,
      projectiles,
      cores,
      turrets,
      wheels,
      powerups,
      rpsUnits,
      stats,
      summary: null
    };

    this.syncStats();
    this.initialShareById = {};
    for (const team of teams) {
      this.initialShareById[team.id] = this.state.stats[team.id]?.sharePct ?? 0;
    }
    const initialLeader = this.computeStandings()[0];
    if (initialLeader) {
      this.state.effectiveDominationPct = this.computeEffectiveDominationPct(initialLeader.teamId);
    }
  }

  private computeEffectiveDominationPct(teamId: string): number {
    const initialShare = this.initialShareById[teamId] ?? 0;
    return Math.min(98, Math.max(this.state.dominationPct, Math.ceil(initialShare + 8)));
  }

  private collectOwnedSpawnCoords(
    grid: TerritoryGridState,
    teamSlot: number,
    marginPx: number
  ): Array<{ x: number; y: number }> {
    const out: Array<{ x: number; y: number }> = [];
    const minX = ARENA_X + marginPx;
    const maxX = ARENA_X + ARENA_SIZE - marginPx;
    const minY = ARENA_Y + marginPx;
    const maxY = ARENA_Y + ARENA_SIZE - marginPx;

    for (let row = 0; row < grid.size; row += 1) {
      for (let col = 0; col < grid.size; col += 1) {
        if (getCell(grid, col, row) !== teamSlot) {
          continue;
        }
        const pos = cellToWorldCenter(grid, col, row);
        if (pos.x >= minX && pos.x <= maxX && pos.y >= minY && pos.y <= maxY) {
          out.push(pos);
        }
      }
    }
    return out;
  }

  step(dtSec: number): number {
    if (this.state.phase === 'finished') {
      return 0;
    }
    return this.clock.advance(dtSec, (dt, tick) => {
      this.stepFixedTickInternal(dt, tick);
    });
  }

  stepTicks(count: number): void {
    const safeCount = Math.max(0, Math.floor(count));
    for (let i = 0; i < safeCount; i += 1) {
      if (this.state.phase === 'finished') {
        break;
      }
      this.clock.advance(this.clock.dt, (dt, tick) => {
        this.stepFixedTickInternal(dt, tick);
      });
    }
  }

  private stepFixedTickInternal(dt: number, tick: number): void {
    if (this.state.phase === 'finished') {
      return;
    }

    this.state.tick = tick;
    this.state.elapsedSec = tick / SIM_HZ;

    for (let i = 0; i < this.state.cores.length; i += 1) {
      const core = this.state.cores[i]!;
      if (core.hitFlash > 0) {
        core.hitFlash = Math.max(0, core.hitFlash - dt);
      }
    }

    if (this.state.gameMode === 'pong-wars') {
      this.stepPongWars(dt);
    } else if (this.state.gameMode === 'cannon-wheel') {
      this.stepCannonWheel(dt);
    } else if (this.state.gameMode === 'rps-arena') {
      this.stepRpsArena(dt);
    } else if (this.state.gameMode === 'swarm-clash') {
      this.stepSwarmArena(dt);
    }

    this.syncStats();
    this.checkWinConditions();
  }

  private recordCaptures(
    captured: ReadonlyArray<{ col: number; row: number; previous: number; x: number; y: number }>,
    team: TeamConfig
  ): void {
    const stat = this.state.stats[team.id];
    for (let i = 0; i < captured.length; i += 1) {
      const cap = captured[i]!;
      if (stat) {
        stat.captures += 1;
      }
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'tile_capture',
        teamId: team.id,
        teamSlot: team.slot,
        previousSlot: cap.previous,
        col: cap.col,
        row: cap.row,
        x: cap.x,
        y: cap.y,
        color: team.color
      });
    }
  }

  private findTeamBySlot(slot: number): TeamConfig | undefined {
    for (let i = 0; i < this.state.teams.length; i += 1) {
      const team = this.state.teams[i]!;
      if (team.slot === slot) {
        return team;
      }
    }
    return undefined;
  }

  private stepPongWars(dt: number): void {
    const rules = this.scenario.rules;

    if (!this.state.endgameSurge && this.state.elapsedSec >= this.state.maxDurationSec * 0.6) {
      this.state.endgameSurge = true;
      const remainingSlots = this.state.teams
        .filter((t) => (this.state.stats[t.id]?.alive ?? true))
        .map((t) => t.slot);
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'endgame_surge',
        remainingSlots
      });
    }

    // Power-up spawning
    if (rules.powerupsEnabled) {
      this.powerupSpawnTimer -= dt;
      if (this.powerupSpawnTimer <= 0) {
        this.powerupSpawnTimer =
          rules.powerupIntervalSec * (this.state.endgameSurge ? 0.68 : 1.0);
        if (this.state.powerups.length < 3) {
          this.spawnPowerup();
        }
      }
    }

    for (let i = 0; i < this.state.powerups.length; i += 1) {
      this.state.powerups[i]!.ageSec += dt;
    }

    const extraSpawnBalls: BallEntity[] = [];
    const eliminatedSlots = new Set<number>();

    for (let i = 0; i < this.state.balls.length; i += 1) {
      const ball = this.state.balls[i]!;
      if (eliminatedSlots.has(ball.teamSlot)) {
        continue;
      }
      const team = this.findTeamBySlot(ball.teamSlot);
      if (!team) {
        continue;
      }

      if (ball.pierceTimer > 0) {
        ball.pierceTimer = Math.max(0, ball.pierceTimer - dt);
      }
      if (ball.giantTimer > 0) {
        ball.giantTimer = Math.max(0, ball.giantTimer - dt);
        ball.radius = ball.giantTimer > 0 ? ball.baseRadius * 1.8 : ball.baseRadius;
      } else {
        ball.radius = ball.baseRadius;
      }

      let targetSpeed = ball.baseSpeed;
      if (rules.underdogBoost) {
        const share = this.state.stats[team.id]?.sharePct ?? 50;
        if (share < 32) {
          const boostFactor = 1 + ((32 - share) / 32) * 0.5;
          targetSpeed *= boostFactor;
        }
      }
      if (this.state.endgameSurge) {
        targetSpeed *= 1.28;
      }
      if (ball.pierceTimer > 0) {
        targetSpeed *= 1.1;
      }

      const res = stepBallOnGrid(
        ball,
        this.state.grid,
        this.state.cores,
        targetSpeed,
        dt,
        this.rng
      );

      if (res.captured.length > 0) {
        this.recordCaptures(res.captured, team);
      }

      for (let h = 0; h < res.coreHits.length; h += 1) {
        const hit = res.coreHits[h]!;
        this.emitCoreHitEvents(hit, eliminatedSlots);
      }

      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 8) {
        ball.trail.shift();
      }

      // Power-up pickups
      for (let p = this.state.powerups.length - 1; p >= 0; p -= 1) {
        const pu = this.state.powerups[p]!;
        const dx = ball.x - pu.x;
        const dy = ball.y - pu.y;
        const hitR = ball.radius + pu.radius;
        if (dx * dx + dy * dy <= hitR * hitR) {
          this.applyPowerupPickup(pu, ball, team, extraSpawnBalls);
          this.state.powerups.splice(p, 1);
        }
      }
    }

    if (eliminatedSlots.size > 0) {
      for (let i = this.state.balls.length - 1; i >= 0; i -= 1) {
        if (eliminatedSlots.has(this.state.balls[i]!.teamSlot)) {
          this.state.balls.splice(i, 1);
        }
      }
    }

    for (let i = 0; i < extraSpawnBalls.length && this.state.balls.length < MAX_BALLS; i += 1) {
      const candidate = extraSpawnBalls[i]!;
      if (!eliminatedSlots.has(candidate.teamSlot)) {
        this.state.balls.push(candidate);
      }
    }
  }

  private spawnPowerup(): void {
    const grid = this.state.grid;
    if (this.scenario.rules.underdogBoost && this.rng.next() < 0.6) {
      let trailingSlot = -1;
      let lowestShare = 35;
      for (const team of this.state.teams) {
        const stat = this.state.stats[team.id];
        if (stat && stat.alive && stat.sharePct < lowestShare) {
          lowestShare = stat.sharePct;
          trailingSlot = team.slot;
        }
      }

      if (trailingSlot > 0) {
        const frontier: Array<{ col: number; row: number }> = [];
        for (let r = 2; r < grid.size - 2; r += 1) {
          for (let c = 2; c < grid.size - 2; c += 1) {
            const owner = getCell(grid, c, r);
            if (owner === CELL_WALL || owner === trailingSlot) {
              continue;
            }
            const nearUnderdog =
              getCell(grid, c - 1, r) === trailingSlot ||
              getCell(grid, c + 1, r) === trailingSlot ||
              getCell(grid, c, r - 1) === trailingSlot ||
              getCell(grid, c, r + 1) === trailingSlot;
            if (nearUnderdog) {
              frontier.push({ col: c, row: r });
            }
          }
        }
        if (frontier.length > 0) {
          const pick = frontier[this.rng.int(0, frontier.length - 1)]!;
          const pos = cellToWorldCenter(grid, pick.col, pick.row);
          const kind = this.rng.pick(POWERUP_KINDS);
          this.state.powerups.push({
            id: this.nextId('pu'),
            kind,
            x: pos.x,
            y: pos.y,
            radius: POWERUP_RADIUS,
            ageSec: 0
          });
          this.ledger.record(this.state.tick, this.state.elapsedSec, {
            type: 'powerup_spawn',
            kind,
            x: pos.x,
            y: pos.y
          });
          return;
        }
      }
    }

    for (let attempt = 0; attempt < 24; attempt += 1) {
      const col = this.rng.int(2, grid.size - 3);
      const row = this.rng.int(2, grid.size - 3);
      if (getCell(grid, col, row) === CELL_WALL) {
        continue;
      }
      const pos = cellToWorldCenter(grid, col, row);
      const kind = this.rng.pick(POWERUP_KINDS);
      this.state.powerups.push({
        id: this.nextId('pu'),
        kind,
        x: pos.x,
        y: pos.y,
        radius: POWERUP_RADIUS,
        ageSec: 0
      });
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'powerup_spawn',
        kind,
        x: pos.x,
        y: pos.y
      });
      return;
    }
  }

  private applyPowerupPickup(
    pu: PowerupEntity,
    ball: BallEntity,
    team: TeamConfig,
    extraSpawnBalls: BallEntity[]
  ): void {
    this.ledger.record(this.state.tick, this.state.elapsedSec, {
      type: 'powerup_pickup',
      kind: pu.kind,
      teamId: team.id,
      teamSlot: team.slot,
      x: pu.x,
      y: pu.y,
      color: team.color
    });

    switch (pu.kind) {
      case 'bomb': {
        const captured = captureRadius(this.state.grid, pu.x, pu.y, 3.2, team.slot);
        this.recordCaptures(captured, team);
        this.ledger.record(this.state.tick, this.state.elapsedSec, {
          type: 'bomb_blast',
          teamId: team.id,
          teamSlot: team.slot,
          x: pu.x,
          y: pu.y,
          radius: 3.2 * this.state.grid.cellSize,
          capturedCount: captured.length,
          color: team.color
        });
        break;
      }
      case 'split': {
        if (this.state.balls.length + extraSpawnBalls.length < MAX_BALLS) {
          const baseAngle = Math.atan2(ball.vy, ball.vx);
          const sign = this.rng.next() < 0.5 ? 1 : -1;
          const angle = baseAngle + sign * ((18 * Math.PI) / 180);
          const v = normalizeVelocityWithAntiAxisLock(
            Math.cos(angle),
            Math.sin(angle),
            ball.baseSpeed,
            this.rng
          );
          extraSpawnBalls.push({
            ...ball,
            id: this.nextId('ball'),
            vx: v.vx,
            vy: v.vy,
            trail: []
          });
        } else {
          ball.baseSpeed = Math.min(960, ball.baseSpeed * 1.15);
        }
        break;
      }
      case 'pierce':
        ball.pierceTimer = 5.0;
        break;
      case 'giant':
        ball.giantTimer = 6.0;
        ball.radius = ball.baseRadius * 1.8;
        break;
    }
  }

  private stepCannonWheel(dt: number): void {
    const coreMap = new Map<number, CoreEntity>();
    for (let i = 0; i < this.state.cores.length; i += 1) {
      const c = this.state.cores[i]!;
      coreMap.set(c.teamSlot, c);
    }

    if (!this.state.endgameSurge && this.state.elapsedSec >= this.state.maxDurationSec * 0.55) {
      this.state.endgameSurge = true;
      const remainingSlots = this.state.teams
        .filter((t) => (this.state.stats[t.id]?.alive ?? true))
        .map((t) => t.slot);
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'endgame_surge',
        remainingSlots
      });
    }

    const wheelSurgeMult = this.state.endgameSurge ? 1.25 : 1.0;

    // 1. Update wheels & resolve spin sectors
    for (let i = 0; i < this.state.wheels.length; i += 1) {
      const wheel = this.state.wheels[i]!;
      const core = coreMap.get(wheel.teamSlot);
      if (core && !core.alive) {
        wheel.alive = false;
        wheel.queuedSalvo = 0;
        continue;
      }

      if (wheel.flashTimer > 0) {
        wheel.flashTimer = Math.max(0, wheel.flashTimer - dt);
      }

      const prevSlice = Math.floor((((wheel.angleDeg % 360) + 360) % 360) / 60);
      wheel.angleDeg = (wheel.angleDeg + wheel.spinSpeedDeg * wheelSurgeMult * dt) % 360;
      const nextSlice = Math.floor((((wheel.angleDeg % 360) + 360) % 360) / 60);

      if (prevSlice !== nextSlice) {
        this.ledger.record(this.state.tick, this.state.elapsedSec, {
          type: 'wheel_tick',
          teamId: wheel.teamId,
          teamSlot: wheel.teamSlot
        });
      }

      wheel.spinTimerSec += dt * wheelSurgeMult;
      if (wheel.spinTimerSec >= wheel.spinPeriodSec) {
        wheel.spinTimerSec -= wheel.spinPeriodSec;
        const normalized = (((-wheel.angleDeg % 360) + 360) % 360);
        const sectorIdx = Math.floor(normalized / 60) % wheel.sectors.length;
        let sector = wheel.sectors[sectorIdx]!;
        let forced = false;

        if (
          (sector === 'x2' || sector === 'add3') &&
          (wheel.consecutiveMultipliers >= ANTI_HOARD_MULTIPLIER_LIMIT ||
            wheel.storedAmmo >= ANTI_HOARD_AMMO_THRESHOLD)
        ) {
          sector = 'release';
          forced = true;
        }

        wheel.lastSector = sector;
        wheel.flashTimer = 0.32;
        wheel.forcedRelease = forced;

        if (sector === 'x2') {
          wheel.storedAmmo = Math.min(MAX_STORED_AMMO, Math.max(2, wheel.storedAmmo * 2));
          wheel.consecutiveMultipliers += 1;
        } else if (sector === 'add3') {
          wheel.storedAmmo = Math.min(MAX_STORED_AMMO, wheel.storedAmmo + 3);
          wheel.consecutiveMultipliers += 1;
        } else if (sector === 'bomb') {
          wheel.consecutiveMultipliers = 0;
          const turret = this.state.turrets.find((t) => t.teamSlot === wheel.teamSlot);
          if (turret) {
            this.spawnTurretProjectile(turret, 4, true);
          }
        } else {
          // 'release'
          wheel.consecutiveMultipliers = 0;
          wheel.queuedSalvo = Math.min(MAX_STORED_AMMO, wheel.queuedSalvo + wheel.storedAmmo);
          wheel.storedAmmo = 1;
        }

        this.ledger.record(this.state.tick, this.state.elapsedSec, {
          type: 'wheel_spin',
          teamId: wheel.teamId,
          teamSlot: wheel.teamSlot,
          sector,
          forced,
          storedAmmo: wheel.storedAmmo
        });
      }
    }

    // 2. Sweep turrets and drain queuedSalvo with Heavy Shell condensation
    for (let i = 0; i < this.state.turrets.length; i += 1) {
      const turret = this.state.turrets[i]!;
      const wheel = this.state.wheels.find((w) => w.teamSlot === turret.teamSlot);
      const core = coreMap.get(turret.teamSlot);
      if ((core && !core.alive) || !wheel || !wheel.alive) {
        continue;
      }

      turret.sweepPhase += dt * 1.85;
      turret.angleRad =
        turret.sweepCenterRad + Math.sin(turret.sweepPhase) * turret.sweepAmplitudeRad;

      if (turret.fireCooldown > 0) {
        turret.fireCooldown = Math.max(0, turret.fireCooldown - dt);
      }

      if (wheel.queuedSalvo > 0 && turret.fireCooldown <= 0) {
        const globalBudget = MAX_PROJECTILES - this.state.projectiles.length;
        if (globalBudget > 0) {
          const targetVolleySlots = Math.min(12, globalBudget);
          const power =
            wheel.queuedSalvo > 12 || globalBudget < 12
              ? Math.min(16, Math.max(1, Math.ceil(wheel.queuedSalvo / Math.max(1, targetVolleySlots))))
              : 1;
          const actualPower = Math.min(wheel.queuedSalvo, power);
          this.spawnTurretProjectile(turret, actualPower, false);
          wheel.queuedSalvo -= actualPower;
          turret.fireCooldown = TURRET_FIRE_INTERVAL_SEC;

          this.ledger.record(this.state.tick, this.state.elapsedSec, {
            type: 'turret_salvo',
            teamId: turret.teamId,
            teamSlot: turret.teamSlot,
            count: 1,
            maxPower: actualPower,
            x: turret.x,
            y: turret.y,
            color: turret.color
          });
        }
      }
    }

    // 3. Step active projectiles
    for (let i = this.state.projectiles.length - 1; i >= 0; i -= 1) {
      const proj = this.state.projectiles[i]!;
      const team = this.findTeamBySlot(proj.teamSlot);
      const res = stepProjectileOnGrid(proj, this.state.grid, this.state.cores, dt);

      if (team && res.captured.length > 0) {
        this.recordCaptures(res.captured, team);
      }

      if (team && res.bombBlast) {
        this.ledger.record(this.state.tick, this.state.elapsedSec, {
          type: 'bomb_blast',
          teamId: team.id,
          teamSlot: team.slot,
          x: res.bombBlast.x,
          y: res.bombBlast.y,
          radius: res.bombBlast.radius,
          capturedCount: res.bombBlast.capturedCount,
          color: team.color
        });
      }

      if (res.coreHit) {
        this.emitCoreHitEvents(res.coreHit);
      }

      if (!res.alive) {
        this.state.projectiles.splice(i, 1);
      }
    }
  }

  private spawnTurretProjectile(turret: TurretEntity, power: number, isBomb: boolean): void {
    if (this.state.projectiles.length >= MAX_PROJECTILES) {
      // Condense into an existing team projectile if at global cap
      for (let i = 0; i < this.state.projectiles.length; i += 1) {
        const existing = this.state.projectiles[i]!;
        if (existing.teamSlot === turret.teamSlot && existing.power < 16) {
          existing.power = Math.min(16, existing.power + power);
          existing.isBomb = existing.isBomb || isBomb;
          existing.radius = existing.isBomb ? 15 : 8 + Math.sqrt(existing.power) * 2.1;
          return;
        }
      }
      return;
    }

    const spread = this.rng.range(-0.07, 0.07);
    const angle = turret.angleRad + spread;
    const speed = Math.max(520, this.scenario.rules.ballSpeed + 120);
    const muzzleDist = 34;

    this.state.projectiles.push({
      id: this.nextId('proj'),
      teamId: turret.teamId,
      teamSlot: turret.teamSlot,
      color: turret.color,
      x: turret.x + Math.cos(angle) * muzzleDist,
      y: turret.y + Math.sin(angle) * muzzleDist,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: isBomb ? 15 : 8 + Math.sqrt(power) * 2.1,
      power: Math.max(1, Math.min(16, power)),
      isBomb,
      ageSec: 0
    });
  }

  private applyUnitStepEvents(res: ReturnType<typeof stepRpsUnits>): number[] {
    for (let i = 0; i < res.captured.length; i += 1) {
      const cap = res.captured[i]!;
      const cellOwner = getCell(this.state.grid, cap.col, cap.row);
      const team = this.findTeamBySlot(cellOwner);
      if (team) {
        this.recordCaptures([cap], team);
      }
    }

    for (let i = 0; i < res.conversions.length; i += 1) {
      const c = res.conversions[i]!;
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'unit_convert',
        winnerSlot: c.winnerSlot,
        loserSlot: c.loserSlot,
        x: c.x,
        y: c.y,
        color: c.color
      });
    }

    for (let i = 0; i < res.eliminations.length; i += 1) {
      const e = res.eliminations[i]!;
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'unit_eliminated',
        winnerSlot: e.winnerSlot,
        loserSlot: e.loserSlot,
        x: e.x,
        y: e.y,
        color: e.color
      });
    }

    const activeSlots: number[] = [];
    for (let i = 0; i < this.state.teams.length; i += 1) {
      const slot = this.state.teams[i]!.slot;
      if (this.state.rpsUnits.some((u) => u.teamSlot === slot)) {
        activeSlots.push(slot);
      }
    }
    return activeSlots;
  }

  private stepRpsArena(dt: number): void {
    const res = stepRpsUnits(
      this.state.rpsUnits,
      this.rpsSpatialHash,
      this.state.grid,
      this.scenario.rules.unitSpeed,
      this.scenario.rules.rpsRule,
      this.state.endgameSurge,
      dt,
      this.rng
    );
    const activeSlots = this.applyUnitStepEvents(res);

    if (!this.state.endgameSurge && activeSlots.length === 2) {
      this.state.endgameSurge = true;
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'endgame_surge',
        remainingSlots: activeSlots
      });
    }
  }

  private stepSwarmArena(dt: number): void {
    const res = stepSwarmUnits(
      this.state.rpsUnits,
      this.rpsSpatialHash,
      this.state.grid,
      this.scenario.rules.unitSpeed,
      this.scenario.rules.rpsRule,
      this.scenario.rules.unitHp,
      this.state.endgameSurge,
      dt,
      this.rng
    );
    const activeSlots = this.applyUnitStepEvents(res);

    const twoTeamFinal = this.state.teams.length > 2 && activeSlots.length === 2;
    const lateSurge = this.state.elapsedSec >= this.state.maxDurationSec * 0.55;
    if (!this.state.endgameSurge && (twoTeamFinal || lateSurge)) {
      this.state.endgameSurge = true;
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'endgame_surge',
        remainingSlots: activeSlots
      });
    }
  }

  private emitCoreHitEvents(
    hit: {
      teamSlot: number;
      teamId: string;
      attackerSlot: number;
      hp: number;
      maxHp: number;
      destroyed: boolean;
      x: number;
      y: number;
      color: string;
    },
    deferBallCleanup?: Set<number>
  ): void {
    this.ledger.record(this.state.tick, this.state.elapsedSec, {
      type: 'core_hit',
      teamId: hit.teamId,
      teamSlot: hit.teamSlot,
      attackerSlot: hit.attackerSlot,
      hp: hit.hp,
      maxHp: hit.maxHp,
      x: hit.x,
      y: hit.y,
      color: hit.color
    });

    if (hit.destroyed) {
      this.ledger.record(this.state.tick, this.state.elapsedSec, {
        type: 'core_destroyed',
        teamId: hit.teamId,
        teamSlot: hit.teamSlot,
        attackerSlot: hit.attackerSlot,
        x: hit.x,
        y: hit.y,
        color: hit.color
      });
      if (deferBallCleanup) {
        deferBallCleanup.add(hit.teamSlot);
      } else {
        for (let i = this.state.balls.length - 1; i >= 0; i -= 1) {
          if (this.state.balls[i]!.teamSlot === hit.teamSlot) {
            this.state.balls.splice(i, 1);
          }
        }
      }
      const wheel = this.state.wheels.find((w) => w.teamSlot === hit.teamSlot);
      if (wheel) {
        wheel.alive = false;
        wheel.queuedSalvo = 0;
      }
    }
  }

  private syncStats(): void {
    const counts = countTeamCells(this.state.grid, this.state.teams.length);
    const totalPlayable = Math.max(1, this.state.grid.totalPlayable);

    for (let i = 0; i < this.state.teams.length; i += 1) {
      const team = this.state.teams[i]!;
      const stat = this.state.stats[team.id]!;
      const cellCount = counts[team.slot] ?? 0;
      stat.cellCount = cellCount;
      stat.sharePct = Number(((cellCount / totalPlayable) * 100).toFixed(1));

      if (isUnitArenaMode(this.state.gameMode)) {
        let uCount = 0;
        for (let u = 0; u < this.state.rpsUnits.length; u += 1) {
          if (this.state.rpsUnits[u]!.teamSlot === team.slot) {
            uCount += 1;
          }
        }
        stat.unitCount = uCount;
        stat.alive = uCount > 0;
      } else {
        const core = this.state.cores.find((c) => c.teamSlot === team.slot);
        if (core) {
          stat.coreHp = core.hp;
          stat.coreMaxHp = core.maxHp;
          stat.alive = core.alive;
        } else {
          stat.alive = cellCount > 0 || this.state.balls.some((b) => b.teamSlot === team.slot);
        }
      }
    }
  }

  private checkWinConditions(): void {
    const standings = this.computeStandings();
    const top = standings[0]!;

    if (isUnitArenaMode(this.state.gameMode)) {
      const aliveFactions = standings.filter((s) => s.unitCount > 0);
      if (aliveFactions.length <= 1) {
        this.finishMatch(aliveFactions[0] ?? top, 'last_faction', standings);
        return;
      }
    } else {
      if (this.state.cores.length > 0) {
        const aliveCores = standings.filter((s) => s.coreHp > 0);
        if (aliveCores.length <= 1) {
          this.finishMatch(aliveCores[0] ?? top, 'last_core', standings);
          return;
        }
      }

      const effectiveDomination = this.computeEffectiveDominationPct(top.teamId);
      this.state.effectiveDominationPct = effectiveDomination;
      if (top.sharePct >= effectiveDomination) {
        this.finishMatch(top, 'domination', standings);
        return;
      }
    }

    if (this.state.elapsedSec >= this.state.maxDurationSec) {
      this.finishMatch(top, 'time_limit', standings);
    }
  }

  private computeStandings(): TeamStats[] {
    const list = Object.values(this.state.stats).map((s) => ({ ...s }));
    list.sort((a, b) => {
      if (isUnitArenaMode(this.state.gameMode)) {
        if (b.unitCount !== a.unitCount) return b.unitCount - a.unitCount;
        if (b.cellCount !== a.cellCount) return b.cellCount - a.cellCount;
      } else {
        const aAlive = this.state.cores.length > 0 ? (a.coreHp > 0 ? 1 : 0) : 1;
        const bAlive = this.state.cores.length > 0 ? (b.coreHp > 0 ? 1 : 0) : 1;
        if (bAlive !== aAlive) return bAlive - aAlive;
        if (b.cellCount !== a.cellCount) return b.cellCount - a.cellCount;
        if (b.coreHp !== a.coreHp) return b.coreHp - a.coreHp;
        if (b.captures !== a.captures) return b.captures - a.captures;
      }
      return a.teamSlot - b.teamSlot;
    });
    return list;
  }

  private finishMatch(winner: TeamStats, reason: FinishReason, standings: TeamStats[]): void {
    this.state.phase = 'finished';
    this.state.summary = {
      winnerId: winner.teamId,
      winnerSlot: winner.teamSlot,
      winnerLabel: winner.label,
      winnerColor: winner.color,
      reason,
      durationSec: Number(this.state.elapsedSec.toFixed(2)),
      winnerSharePct: winner.sharePct,
      standings
    };

    this.ledger.record(this.state.tick, this.state.elapsedSec, {
      type: 'match_end',
      winnerId: winner.teamId,
      winnerSlot: winner.teamSlot,
      reason,
      durationSec: this.state.summary.durationSec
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

  getSummary(): MatchSummary | null {
    return this.state.summary;
  }
}
