import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRng } from '@games/core';
import { describe, expect, it } from 'vitest';
import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  CELL_WALL,
  MAX_BALLS,
  MAX_PROJECTILES,
  MAX_STORED_AMMO,
  SIM_HZ,
  TerritoryBattleEngine,
  cellToWorldCenter,
  countTeamCells,
  createGrid,
  getCell,
  normalizeVelocityWithAntiAxisLock,
  rpsBeats,
  setCell,
  stepBallOnGrid,
  stepRpsUnits,
  stepSwarmUnits,
  worldToCell,
  type BallEntity,
  type RpsUnitEntity,
  type ScenarioConfig
} from '../src/sim';
import { SpatialHashGrid } from '../src/sim/spatialHash';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCENARIOS_DIR = path.resolve(__dirname, '../scenarios');

function loadPreset(filename: string): ScenarioConfig {
  const raw = fs.readFileSync(path.join(SCENARIOS_DIR, filename), 'utf8');
  return JSON.parse(raw) as ScenarioConfig;
}

describe('territory-battle mechanics, anti-tunneling, and caps', () => {
  it('prevents 2200 px/s ball from tunneling through a 1-cell CELL_WALL barrier', () => {
    const grid = createGrid(32, 'split', 2);
    const wallCol = 16;
    for (let r = 0; r < grid.size; r += 1) {
      grid.cells[r * grid.size + wallCol] = CELL_WALL;
    }

    const rng = createRng(9911);
    const startCenter = cellToWorldCenter(grid, 14, 16);
    const ball: BallEntity = {
      id: 'fast-ball',
      teamId: 'team-1',
      teamSlot: 1,
      label: 'Test',
      color: '#FF4D2E',
      hpDisplay: 'badge',
      emblem: 'none',
      x: startCenter.x,
      y: startCenter.y,
      vx: 2200,
      vy: 140,
      radius: 16,
      baseRadius: 16,
      baseSpeed: 2200,
      pierceTimer: 0,
      giantTimer: 0,
      trail: []
    };

    const wallLeftX = ARENA_X + wallCol * grid.cellSize;
    for (let i = 0; i < 60; i += 1) {
      stepBallOnGrid(ball, grid, [], 2200, 1 / SIM_HZ, rng);
      expect(ball.x + ball.radius).toBeLessThanOrEqual(wallLeftX + 1.5);
    }
  });

  it('prevents axis-locked vertical/horizontal loops via minimum perpendicular velocity nudge', () => {
    const rng = createRng(4242);
    const fixed = normalizeVelocityWithAntiAxisLock(0.0001, 540, 540, rng);
    expect(Math.abs(fixed.vx)).toBeGreaterThanOrEqual(540 * 0.14);
    expect(Math.abs(fixed.vy)).toBeGreaterThanOrEqual(540 * 0.14);
    expect(Math.hypot(fixed.vx, fixed.vy)).toBeCloseTo(540, 3);
  });

  it('enforces MAX_PROJECTILES = 160, storedAmmo <= 2048, Heavy Shell condensation, and anti-hoard forced release', () => {
    const quad = loadPreset('quad-cannon-wheel.json');
    const engine = new TerritoryBattleEngine(quad);
    const state = engine.getState();

    // Seed wheel 1 with high storedAmmo above anti-hoard threshold (512)
    const wheel1 = state.wheels[0]!;
    wheel1.storedAmmo = 900;
    wheel1.consecutiveMultipliers = 4;

    let maxObservedProjectiles = 0;
    let sawHeavyShell = false;
    let sawForcedRelease = false;

    for (let t = 0; t < SIM_HZ * 8; t += 1) {
      engine.stepTicks(1);
      const s = engine.getState();
      if (s.projectiles.length > maxObservedProjectiles) {
        maxObservedProjectiles = s.projectiles.length;
      }
      expect(s.projectiles.length).toBeLessThanOrEqual(MAX_PROJECTILES);

      for (const w of s.wheels) {
        expect(w.storedAmmo).toBeLessThanOrEqual(MAX_STORED_AMMO);
      }
      for (const p of s.projectiles) {
        if (p.power > 1) {
          sawHeavyShell = true;
        }
      }
      for (const ev of engine.drainEvents()) {
        if (ev.payload.type === 'wheel_spin' && ev.payload.forced) {
          sawForcedRelease = true;
        }
      }
    }

    expect(maxObservedProjectiles).toBeGreaterThan(0);
    expect(maxObservedProjectiles).toBeLessThanOrEqual(MAX_PROJECTILES);
    expect(sawHeavyShell).toBe(true);
    expect(sawForcedRelease).toBe(true);
  });

  it('eliminates a team and finishes cannon-wheel when Capital Cores are destroyed', () => {
    const base = loadPreset('quad-cannon-wheel.json');
    const duel: ScenarioConfig = {
      ...base,
      id: 'core-duel-test',
      teams: base.teams.slice(0, 2),
      rules: {
        ...base.rules,
        coreHp: 4,
        maxDurationSec: 40
      }
    };

    const engine = new TerritoryBattleEngine(duel);
    const state = engine.getState();
    // Directly place fast team-1 heavy projectiles aimed at team-2 core
    const core2 = state.cores.find((c) => c.teamSlot === 2)!;
    expect(core2.alive).toBe(true);

    for (let k = 0; k < 4; k += 1) {
      state.projectiles.push({
        id: `test-proj-${k}`,
        teamId: 'team-1',
        teamSlot: 1,
        color: '#FF4D2E',
        x: core2.x - 28 - k * 8,
        y: core2.y - 28 - k * 8,
        vx: 700,
        vy: 700,
        radius: 12,
        power: 6,
        isBomb: false,
        ageSec: 0
      });
    }

    engine.stepTicks(SIM_HZ);

    expect(core2.alive).toBe(false);
    expect(state.phase).toBe('finished');
    expect(state.summary?.reason).toBe('last_core');
    expect(state.summary?.winnerSlot).toBe(1);
  });

  it('supports cyclic RPS dominance (1>3>2>1), conversion, elimination, and endgameSurge', () => {
    expect(rpsBeats(1, 3)).toBe(true);
    expect(rpsBeats(3, 2)).toBe(true);
    expect(rpsBeats(2, 1)).toBe(true);
    expect(rpsBeats(3, 1)).toBe(false);

    const rpsBase = loadPreset('rps-showdown.json');
    const convEngine = new TerritoryBattleEngine(rpsBase);
    convEngine.stepTicks(SIM_HZ * 6);
    const convEvents = convEngine.allEvents().map((e) => e.payload.type);
    expect(convEvents).toContain('unit_convert');

    // Keep units clear of CELL_WALL in pillars layout
    for (const unit of convEngine.getState().rpsUnits) {
      const coord = worldToCell(convEngine.getState().grid, unit.x, unit.y);
      expect(getCell(convEngine.getState().grid, coord.col, coord.row)).not.toBe(CELL_WALL);
    }

    // Elimination mode + Endgame Surge when only 2 factions remain
    const elimScenario: ScenarioConfig = {
      ...rpsBase,
      id: 'rps-elim-test',
      rules: {
        ...rpsBase.rules,
        rpsRule: 'elimination',
        unitsPerTeam: 14,
        maxDurationSec: 50
      }
    };
    const elimEngine = new TerritoryBattleEngine(elimScenario);
    const elimState = elimEngine.getState();
    // Remove faction 3 to verify Endgame Surge triggers cleanly with 2 factions remaining
    for (let i = elimState.rpsUnits.length - 1; i >= 0; i -= 1) {
      if (elimState.rpsUnits[i]!.teamSlot === 3) {
        elimState.rpsUnits.splice(i, 1);
      }
    }
    elimEngine.stepTicks(SIM_HZ);
    expect(elimEngine.getState().endgameSurge).toBe(true);
  });

  it('activates pong-wars powerups (split capped at MAX_BALLS, giant, pierce, bomb) and underdogBoost', () => {
    const base = loadPreset('underdog-comeback.json');
    const engine = new TerritoryBattleEngine(base);
    const state = engine.getState();

    // Verify underdog-comeback stays running past tick 1 and asymmetric Team 1 starts around ~12%
    engine.stepTicks(10);
    expect(state.phase).toBe('running');
    expect(state.stats['team-1']!.sharePct).toBeGreaterThan(7);
    expect(state.stats['team-1']!.sharePct).toBeLessThan(22);

    // Inject split powerups right in front of balls until MAX_BALLS cap is exercised
    for (let i = 0; i < 30; i += 1) {
      const b = state.balls[0]!;
      state.powerups.push({
        id: `pu-split-${i}`,
        kind: 'split',
        x: b.x,
        y: b.y,
        radius: 30,
        ageSec: 0
      });
      engine.stepTicks(1);
    }

    expect(state.balls.length).toBeLessThanOrEqual(MAX_BALLS);
    expect(state.balls.length).toBeGreaterThan(4);

    // Trigger giant, pierce, and bomb powerups
    const b0 = state.balls[0]!;
    state.powerups.push({
      id: 'pu-giant-test',
      kind: 'giant',
      x: b0.x,
      y: b0.y,
      radius: 35,
      ageSec: 0
    });
    engine.stepTicks(1);
    expect(b0.giantTimer).toBeGreaterThan(0);
    expect(b0.radius).toBeGreaterThan(b0.baseRadius);

    state.powerups.push({
      id: 'pu-pierce-test',
      kind: 'pierce',
      x: b0.x,
      y: b0.y,
      radius: 35,
      ageSec: 0
    });
    engine.stepTicks(1);
    expect(b0.pierceTimer).toBeGreaterThan(0);

    setCell(state.grid, 26, 26, 2);
    const enemyCenter = cellToWorldCenter(state.grid, 26, 26);
    b0.x = enemyCenter.x;
    b0.y = enemyCenter.y;
    state.powerups.push({
      id: 'pu-bomb-test',
      kind: 'bomb',
      x: b0.x,
      y: b0.y,
      radius: 40,
      ageSec: 0
    });
    engine.stepTicks(2);
    const bombEvents = engine
      .allEvents()
      .filter((e) => e.payload.type === 'bomb_blast');
    expect(bombEvents.length).toBeGreaterThan(0);
  });

  it('finishes all 5 built-in presets cleanly within maxDurationSec with zero NaN coordinates', () => {
    const presets = [
      'classic-pong-wars.json',
      'quad-cannon-wheel.json',
      'rps-showdown.json',
      'swarm-clash.json',
      'underdog-comeback.json'
    ];

    for (const file of presets) {
      const scenario = loadPreset(file);
      const engine = new TerritoryBattleEngine(scenario);
      const maxTicks = (scenario.rules.maxDurationSec + 2) * SIM_HZ;
      engine.stepTicks(maxTicks);

      const state = engine.getState();
      expect(state.phase, `${file} must finish`).toBe('finished');
      expect(state.summary).not.toBeNull();
      expect(state.summary!.durationSec).toBeLessThanOrEqual(scenario.rules.maxDurationSec + 0.05);

      for (const ball of state.balls) {
        expect(Number.isFinite(ball.x)).toBe(true);
        expect(Number.isFinite(ball.y)).toBe(true);
        expect(ball.x).toBeGreaterThanOrEqual(ARENA_X);
        expect(ball.x).toBeLessThanOrEqual(ARENA_X + ARENA_SIZE);
        expect(ball.y).toBeGreaterThanOrEqual(ARENA_Y);
        expect(ball.y).toBeLessThanOrEqual(ARENA_Y + ARENA_SIZE);
      }

      for (const unit of state.rpsUnits) {
        expect(Number.isFinite(unit.x)).toBe(true);
        expect(Number.isFinite(unit.y)).toBe(true);
      }
    }
  });

  it('delivers dramatic pacing, endgameSurge, core pressure, and underdog rally across curated presets', () => {
    const classic = loadPreset('classic-pong-wars.json');
    const classicEngine = new TerritoryBattleEngine(classic);
    classicEngine.stepTicks((classic.rules.maxDurationSec + 1) * SIM_HZ);
    expect(classicEngine.getState().endgameSurge).toBe(true);
    expect(classicEngine.getSummary()?.reason).toBe('domination');

    const quad = loadPreset('quad-cannon-wheel.json');
    const quadEngine = new TerritoryBattleEngine(quad);
    quadEngine.stepTicks((quad.rules.maxDurationSec + 1) * SIM_HZ);
    const quadEvents = quadEngine.allEvents().map((e) => e.payload.type);
    expect(quadEngine.getState().endgameSurge).toBe(true);
    expect(quadEvents).toContain('core_hit');

    const rps = loadPreset('rps-showdown.json');
    const rpsEngine = new TerritoryBattleEngine(rps);
    rpsEngine.stepTicks((rps.rules.maxDurationSec + 1) * SIM_HZ);
    const rpsSummary = rpsEngine.getSummary()!;
    expect(rpsSummary.reason).toBe('last_faction');
    expect(rpsSummary.durationSec).toBeGreaterThanOrEqual(18);
    expect(rpsSummary.durationSec).toBeLessThanOrEqual(52);

    const swarm = loadPreset('swarm-clash.json');
    const swarmEngine = new TerritoryBattleEngine(swarm);
    swarmEngine.stepTicks((swarm.rules.maxDurationSec + 1) * SIM_HZ);
    const swarmSummary = swarmEngine.getSummary()!;
    expect(swarmEngine.getState().endgameSurge).toBe(true);
    expect(swarmSummary.reason).toBe('last_faction');
    expect(swarmSummary.durationSec).toBeGreaterThanOrEqual(18);
    expect(swarmSummary.durationSec).toBeLessThanOrEqual(52);

    const underdog = loadPreset('underdog-comeback.json');
    const underdogEngine = new TerritoryBattleEngine(underdog);
    let peakTeam1 = 0;
    for (let s = 0; s < underdog.rules.maxDurationSec + 1; s += 1) {
      underdogEngine.stepTicks(SIM_HZ);
      const share = underdogEngine.getState().stats['team-1']!.sharePct;
      if (share > peakTeam1) peakTeam1 = share;
      if (underdogEngine.getState().phase === 'finished') break;
    }
    expect(peakTeam1).toBeGreaterThanOrEqual(35);
    expect(underdogEngine.getSummary()?.winnerId).toBe('team-1');
  });

  it('resolves RPS contact symmetrically regardless of unit array index order', () => {
    const grid = createGrid(32, 'split', 3);
    const spatialHash = new SpatialHashGrid<RpsUnitEntity>(72);
    const rng = createRng(1357);

    const scissorsAtZero: RpsUnitEntity = {
      id: 'u-scissors',
      teamId: 'team-3',
      teamSlot: 3,
      color: '#FACC15',
      emblem: 'scissors',
      x: ARENA_X + 480,
      y: ARENA_Y + 480,
      vx: 0,
      vy: 0,
      radius: 15,
      convertFlash: 0,
      convertCooldown: 0
    };
    const rockAtOne: RpsUnitEntity = {
      id: 'u-rock',
      teamId: 'team-1',
      teamSlot: 1,
      color: '#FF4D2E',
      emblem: 'rock',
      x: ARENA_X + 480 + 28,
      y: ARENA_Y + 480,
      vx: 0,
      vy: 0,
      radius: 15,
      convertFlash: 0,
      convertCooldown: 0
    };

    const units = [scissorsAtZero, rockAtOne];
    const res = stepRpsUnits(units, spatialHash, grid, 200, 'conversion', false, 1 / SIM_HZ, rng);
    expect(res.conversions.length).toBe(1);
    expect(scissorsAtZero.teamSlot).toBe(1);
    expect(rockAtOne.teamSlot).toBe(1);
  });

  it('prevents same-tick chain conversions and grants newly converted RPS units a passive grace period', () => {
    const grid = createGrid(32, 'split', 3);
    const spatialHash = new SpatialHashGrid<RpsUnitEntity>(72);
    const rng = createRng(777);

    // 1 Paper touches Rock-0, which tightly touches Rock-1..3 in a cluster
    const units: RpsUnitEntity[] = [
      {
        id: 'u-paper',
        teamId: 'team-2',
        teamSlot: 2,
        color: '#38BDF8',
        emblem: 'paper',
        x: ARENA_X + 460,
        y: ARENA_Y + 480,
        vx: 0,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0
      },
      {
        id: 'u-rock-0',
        teamId: 'team-1',
        teamSlot: 1,
        color: '#FF4D2E',
        emblem: 'rock',
        x: ARENA_X + 482,
        y: ARENA_Y + 480,
        vx: 0,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0
      },
      {
        id: 'u-rock-1',
        teamId: 'team-1',
        teamSlot: 1,
        color: '#FF4D2E',
        emblem: 'rock',
        x: ARENA_X + 506,
        y: ARENA_Y + 480,
        vx: 0,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0
      },
      {
        id: 'u-rock-2',
        teamId: 'team-1',
        teamSlot: 1,
        color: '#FF4D2E',
        emblem: 'rock',
        x: ARENA_X + 530,
        y: ARENA_Y + 480,
        vx: 0,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0
      }
    ];

    const res1 = stepRpsUnits(units, spatialHash, grid, 175, 'conversion', false, 1 / SIM_HZ, rng);
    // Only Rock-0 is converted on tick 1; Paper goes on 0.16s cooldown and Rock-0 enters 0.60s passive grace
    expect(res1.conversions.length).toBe(1);
    expect(units[1]!.teamSlot).toBe(2);
    expect(units[1]!.convertFlash).toBeCloseTo(0.6, 2);
    expect(units[2]!.teamSlot).toBe(1);
    expect(units[3]!.teamSlot).toBe(1);

    // Step 10 ticks (~83 ms): newly converted Rock-0 cannot convert Rock-1/2 while convertFlash > 0
    for (let t = 0; t < 10; t += 1) {
      units[0]!.x = ARENA_X + 200; // keep original Paper far away so only Rock-0 is near Rock-1/2
      stepRpsUnits(units, spatialHash, grid, 175, 'conversion', false, 1 / SIM_HZ, rng);
    }
    expect(units[2]!.teamSlot).toBe(1);
    expect(units[3]!.teamSlot).toBe(1);
  });

  it('cleans up destroyed core balls without skipping surviving balls mid-loop and exposes effectiveDominationPct', () => {
    const underdog = loadPreset('underdog-comeback.json');
    const underdogEngine = new TerritoryBattleEngine(underdog);
    expect(underdogEngine.getState().effectiveDominationPct).toBeGreaterThan(
      underdogEngine.getState().dominationPct
    );
    expect(underdogEngine.getState().effectiveDominationPct).toBeGreaterThanOrEqual(95);

    const base = loadPreset('classic-pong-wars.json');
    const corePong: ScenarioConfig = {
      ...base,
      id: 'core-pong-cleanup',
      rules: {
        ...base.rules,
        capitalCores: true,
        coreHp: 6,
        ballsPerTeam: 2
      }
    };
    const engine = new TerritoryBattleEngine(corePong);
    const state = engine.getState();

    const core1 = state.cores.find((c) => c.teamSlot === 1)!;
    core1.hp = 1;
    const team2Balls = state.balls.filter((b) => b.teamSlot === 2);
    expect(team2Balls.length).toBe(2);

    const killer = team2Balls[0]!;
    const survivor = team2Balls[1]!;
    // Place killer right inside core1 collision radius with pierce so it impacts core1 directly
    killer.x = core1.x + core1.radius + killer.radius - 2;
    killer.y = core1.y;
    killer.vx = -400;
    killer.vy = 100;
    killer.pierceTimer = 2;

    const prevX = survivor.x;
    const prevY = survivor.y;

    engine.stepTicks(1);

    expect(core1.alive).toBe(false);
    expect(state.balls.some((b) => b.teamSlot === 1)).toBe(false);
    expect(Math.hypot(survivor.x - prevX, survivor.y - prevY)).toBeGreaterThan(0);
  });

  it('assigns balanced 120-degree sectors with direct 3-way adjacency for 3-faction pillars RPS layout', () => {
    const grid = createGrid(32, 'pillars', 3);
    const counts = countTeamCells(grid, 3);
    const totalPlayable = counts[1]! + counts[2]! + counts[3]!;
    for (const slot of [1, 2, 3]) {
      const share = counts[slot]! / totalPlayable;
      expect(share).toBeGreaterThanOrEqual(0.3);
      expect(share).toBeLessThanOrEqual(0.36);
    }

    const adj = new Set<string>();
    for (let r = 0; r < grid.size; r += 1) {
      for (let c = 0; c < grid.size; c += 1) {
        const a = grid.cells[r * grid.size + c]!;
        if (a < 1 || a > 3) continue;
        if (c + 1 < grid.size) {
          const b = grid.cells[r * grid.size + (c + 1)]!;
          if (b >= 1 && b <= 3 && a !== b) {
            adj.add(a < b ? `${a}-${b}` : `${b}-${a}`);
          }
        }
        if (r + 1 < grid.size) {
          const b = grid.cells[(r + 1) * grid.size + c]!;
          if (b >= 1 && b <= 3 && a !== b) {
            adj.add(a < b ? `${a}-${b}` : `${b}-${a}`);
          }
        }
      }
    }
    expect(adj.has('1-2')).toBe(true);
    expect(adj.has('2-3')).toBe(true);
    expect(adj.has('1-3')).toBe(true);
  });

  it('dynamically partitions N-team Voronoi grids fairly for N = 2, 3, 4, 5 and organic seeds', () => {
    for (const n of [2, 3, 4, 5]) {
      const grid = createGrid(32, 'split', n);
      const counts = countTeamCells(grid, n);
      const expected = 1 / n;
      let sum = 0;
      for (let slot = 1; slot <= n; slot += 1) {
        const share = counts[slot]! / grid.totalPlayable;
        sum += counts[slot]!;
        expect(share).toBeGreaterThanOrEqual(expected - 0.05);
        expect(share).toBeLessThanOrEqual(expected + 0.05);
      }
      expect(sum).toBe(grid.totalPlayable);
    }

    const organic = createGrid(32, 'split', 4, 20263290);
    const organicCounts = countTeamCells(organic, 4);
    for (let slot = 1; slot <= 4; slot += 1) {
      const share = organicCounts[slot]! / organic.totalPlayable;
      expect(share).toBeGreaterThanOrEqual(0.18);
      expect(share).toBeLessThanOrEqual(0.32);
    }
  });

  it('supports 2, 3, and 4 custom teams in swarm-clash and engages actively with 2 teams (no passive fleeing)', () => {
    const base = loadPreset('swarm-clash.json');
    for (const teamCount of [2, 3, 4]) {
      const scenario: ScenarioConfig = {
        ...base,
        id: `swarm-${teamCount}`,
        teams: base.teams.slice(0, teamCount),
        rules: {
          ...base.rules,
          unitsPerTeam: 12,
          unitHp: 1,
          maxDurationSec: 45
        }
      };
      const engine = new TerritoryBattleEngine(scenario);
      expect(engine.getState().teams).toHaveLength(teamCount);
      expect(engine.getState().rpsUnits[0]!.emblem).toBe(base.teams[0]!.emblem);

      // Step 2.5 s so 2-team units actively close toward enemy rather than running away
      engine.stepTicks(Math.round(SIM_HZ * 2.5));
      if (teamCount === 2) {
        engine.stepTicks(SIM_HZ * 44);
        const summary = engine.getSummary();
        expect(engine.getState().phase).toBe('finished');
        expect(summary?.reason).toBe('last_faction');
      }
    }
  });

  it('resolves instant conversion at unitHp=1 with anti-cascade grace and multi-hit HP reduction at unitHp=3', () => {
    const grid = createGrid(32, 'split', 2);
    const spatialHash = new SpatialHashGrid<RpsUnitEntity>(72);
    const rng = createRng(9123);

    // 1) unitHp = 1 instant touch + anti-cascade grace
    const units1: RpsUnitEntity[] = [
      {
        id: 'a1',
        teamId: 'team-1',
        teamSlot: 1,
        color: '#FF4D2E',
        emblem: 'crown',
        x: ARENA_X + 180,
        y: ARENA_Y + 300,
        vx: 160,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0,
        hp: 1,
        maxHp: 1,
        hitFlash: 0
      },
      {
        id: 'b1',
        teamId: 'team-2',
        teamSlot: 2,
        color: '#38BDF8',
        emblem: 'shield',
        x: ARENA_X + 206,
        y: ARENA_Y + 300,
        vx: -160,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0,
        hp: 1,
        maxHp: 1,
        hitFlash: 0
      },
      {
        id: 'a2',
        teamId: 'team-1',
        teamSlot: 1,
        color: '#FF4D2E',
        emblem: 'crown',
        x: ARENA_X + 152,
        y: ARENA_Y + 300,
        vx: 160,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0,
        hp: 1,
        maxHp: 1,
        hitFlash: 0
      }
    ];

    const res1 = stepSwarmUnits(units1, spatialHash, grid, 160, 'conversion', 1, false, 1 / SIM_HZ, rng);
    expect(res1.conversions).toHaveLength(1);
    const converted = units1.find((u) => u.convertFlash > 0)!;
    expect(converted.convertFlash).toBeCloseTo(0.65, 2);

    // 2) unitHp = 3 deals non-lethal damage on first hit and eliminates when HP reaches 0
    const units3: RpsUnitEntity[] = [
      {
        id: 'h1',
        teamId: 'team-1',
        teamSlot: 1,
        color: '#FF4D2E',
        emblem: 'crown',
        x: ARENA_X + 220,
        y: ARENA_Y + 420,
        vx: 160,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0,
        hp: 3,
        maxHp: 3,
        hitFlash: 0
      },
      {
        id: 'h2',
        teamId: 'team-2',
        teamSlot: 2,
        color: '#38BDF8',
        emblem: 'shield',
        x: ARENA_X + 244,
        y: ARENA_Y + 420,
        vx: -160,
        vy: 0,
        radius: 19,
        convertFlash: 0,
        convertCooldown: 0,
        hp: 3,
        maxHp: 3,
        hitFlash: 0
      }
    ];
    const res3a = stepSwarmUnits(units3, spatialHash, grid, 160, 'elimination', 3, false, 1 / SIM_HZ, rng);
    expect(res3a.eliminations).toHaveLength(0);
    expect(units3).toHaveLength(2);
    expect(units3[0]!.hp! + units3[1]!.hp!).toBeLessThan(6);

    // Step at 120 Hz until repeated clashes reduce the loser's HP to 0 and trigger elimination
    let totalElims = 0;
    for (let t = 0; t < SIM_HZ * 8 && units3.length === 2; t += 1) {
      const step = stepSwarmUnits(
        units3,
        spatialHash,
        grid,
        160,
        'elimination',
        3,
        false,
        1 / SIM_HZ,
        rng
      );
      totalElims += step.eliminations.length;
    }
    expect(totalElims).toBe(1);
    expect(units3).toHaveLength(1);
  });
});
