import { resolveHpDisplayMode } from '@games/core';
import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  CELL_NEUTRAL,
  CELL_WALL,
  isUnitArenaMode,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type CoreEntity,
  type PowerupEntity,
  type PowerupKind,
  type SimState,
  type TeamConfig
} from '../sim';
import {
  AvatarCache,
  drawCrownIcon,
  drawExpressiveEyes,
  drawPowerupGlyph,
  drawProceduralEmblem,
  type EyeMood
} from './assets';
import type { FxSystem } from './particles';
import {
  computeRoundedShares,
  easeOutCubic,
  getContrastInk,
  mixHex,
  parseHexRgb,
  type PresentationDirector
} from './presentation';
import { getTerritoryTheme, type TerritoryTheme } from './themes';
import { renderWheel } from './wheels';

const FLIP_POP_DURATION_SEC = 0.11;

const POWERUP_SHORT_LABEL: Record<PowerupKind, string> = {
  bomb: 'BOMBA',
  split: '×2 TOP',
  pierce: 'DELİCİ',
  giant: 'DEV'
};

export class TerritoryBattleRenderer {
  private readonly avatars = new AvatarCache();
  private gridCanvas: HTMLCanvasElement | null = null;
  private gridCtx: CanvasRenderingContext2D | null = null;
  private renderedCells: Uint8Array = new Uint8Array(0);
  private flipTimers: Float32Array = new Float32Array(0);
  private cachedGridSize = 0;
  private cachedThemeId = '';
  private cachedTeamSignature = '';
  private lastClockSec = 0;

  preloadAvatars(teams: readonly TeamConfig[]): void {
    for (const team of teams) {
      if (team.avatarUrl) {
        this.avatars.preload(team.avatarUrl);
      }
    }
  }

  private ensureOffscreenGrid(): boolean {
    if (this.gridCanvas && this.gridCtx) {
      return true;
    }
    if (typeof document === 'undefined') {
      return false;
    }
    const canvas = document.createElement('canvas');
    canvas.width = ARENA_SIZE;
    canvas.height = ARENA_SIZE;
    const context = canvas.getContext('2d');
    if (!context) {
      return false;
    }
    this.gridCanvas = canvas;
    this.gridCtx = context;
    return true;
  }

  private computeTeamSignature(teams: readonly TeamConfig[]): string {
    return teams.map((t) => `${t.slot}:${t.color}`).join('|');
  }

  private paintSingleCell(
    gCtx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme,
    teamColors: readonly string[],
    col: number,
    row: number
  ): void {
    const size = state.grid.size;
    const cs = state.grid.cellSize;
    const val = state.grid.cells[row * size + col]!;
    const x = col * cs;
    const y = row * cs;

    if (val === CELL_WALL) {
      gCtx.fillStyle = theme.wallFill;
      gCtx.fillRect(x, y, cs, cs);
      gCtx.fillStyle = theme.cellHighlight;
      gCtx.fillRect(x + 1, y + 1, cs - 2, Math.max(2, cs * 0.14));
      gCtx.strokeStyle = theme.wallStroke;
      gCtx.lineWidth = Math.max(1.5, cs * 0.08);
      gCtx.strokeRect(x + 1, y + 1, cs - 2, cs - 2);
      return;
    }

    if (val === CELL_NEUTRAL) {
      gCtx.fillStyle = theme.neutralFill;
      gCtx.fillRect(x, y, cs, cs);
    } else {
      gCtx.fillStyle = teamColors[val] ?? theme.neutralFill;
      gCtx.fillRect(x, y, cs, cs);

      // Subtle tactile bevel for non-neutral owned territory tiles
      const bevelH = Math.max(1.5, cs * 0.1);
      gCtx.fillStyle = theme.cellHighlight;
      gCtx.fillRect(x, y, cs, bevelH);
      gCtx.fillStyle = theme.cellShade;
      gCtx.fillRect(x, y + cs - bevelH, cs, bevelH);
    }

    // Subtle tile grid seam
    gCtx.strokeStyle = theme.gridLine;
    gCtx.lineWidth = 1;
    gCtx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

    // Crisp frontier edge where neighboring cell has a different non-wall owner
    const neighbors = [
      [col, row - 1, x, y, x + cs, y],
      [col + 1, row, x + cs, y, x + cs, y + cs],
      [col, row + 1, x, y + cs, x + cs, y + cs],
      [col - 1, row, x, y, x, y + cs]
    ] as const;

    gCtx.strokeStyle = theme.frontierColor;
    gCtx.lineWidth = Math.max(2, cs * 0.09);
    for (let n = 0; n < neighbors.length; n += 1) {
      const [nc, nr, x1, y1, x2, y2] = neighbors[n]!;
      if (nc < 0 || nc >= size || nr < 0 || nr >= size) {
        continue;
      }
      const nVal = state.grid.cells[nr * size + nc]!;
      if (nVal !== val && nVal !== CELL_WALL) {
        gCtx.beginPath();
        gCtx.moveTo(x1, y1);
        gCtx.lineTo(x2, y2);
        gCtx.stroke();
      }
    }
  }

  private syncDirtyGrid(state: SimState, theme: TerritoryTheme): void {
    if (!this.ensureOffscreenGrid() || !this.gridCtx) {
      return;
    }

    const gCtx = this.gridCtx;
    const cells = state.grid.cells;
    const size = state.grid.size;
    const total = cells.length;
    const teamSig = this.computeTeamSignature(state.teams);

    const teamColors: string[] = [theme.neutralFill];
    for (const t of state.teams) {
      teamColors[t.slot] = t.color;
    }

    const dt = Math.max(0, Math.min(0.05, state.elapsedSec - this.lastClockSec));
    this.lastClockSec = state.elapsedSec;

    const fullRepaint =
      this.renderedCells.length !== total ||
      this.cachedGridSize !== size ||
      this.cachedThemeId !== state.themeId ||
      this.cachedTeamSignature !== teamSig ||
      state.tick === 0;

    if (fullRepaint) {
      this.renderedCells = new Uint8Array(cells);
      this.flipTimers = new Float32Array(total);
      this.cachedGridSize = size;
      this.cachedThemeId = state.themeId;
      this.cachedTeamSignature = teamSig;

      gCtx.fillStyle = theme.arenaBg;
      gCtx.fillRect(0, 0, ARENA_SIZE, ARENA_SIZE);

      for (let row = 0; row < size; row += 1) {
        for (let col = 0; col < size; col += 1) {
          this.paintSingleCell(gCtx, state, theme, teamColors, col, row);
        }
      }
      return;
    }

    // Decay flip timers
    for (let i = 0; i < total; i += 1) {
      if (this.flipTimers[i]! > 0) {
        this.flipTimers[i] = Math.max(0, this.flipTimers[i]! - dt);
      }
    }

    // Diff state.grid.cells against renderedCells mirror and repaint changed cells + 4-neighbors
    const dirtySet: number[] = [];
    for (let i = 0; i < total; i += 1) {
      if (cells[i] !== this.renderedCells[i]) {
        this.renderedCells[i] = cells[i]!;
        this.flipTimers[i] = FLIP_POP_DURATION_SEC;
        dirtySet.push(i);
      }
    }

    if (dirtySet.length > 0) {
      const painted = new Uint8Array(total);
      for (let i = 0; i < dirtySet.length; i += 1) {
        const idx = dirtySet[i]!;
        const col = idx % size;
        const row = Math.floor(idx / size);

        const coords = [
          [col, row],
          [col - 1, row],
          [col + 1, row],
          [col, row - 1],
          [col, row + 1]
        ] as const;

        for (let k = 0; k < coords.length; k += 1) {
          const [c, r] = coords[k]!;
          if (c < 0 || c >= size || r < 0 || r >= size) {
            continue;
          }
          const nIdx = r * size + c;
          if (painted[nIdx]) {
            continue;
          }
          painted[nIdx] = 1;
          this.paintSingleCell(gCtx, state, theme, teamColors, c, r);
        }
      }
    }
  }

  private getRoundedShareMap(state: SimState): Record<string, number> {
    return computeRoundedShares(
      state.teams.map((t) => ({
        id: t.id,
        rawPct: state.stats[t.id]?.sharePct ?? 0
      }))
    );
  }

  render(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    fx: FxSystem,
    presentation?: PresentationDirector
  ): void {
    const theme = getTerritoryTheme(state.themeId);
    const remSec = Math.max(0, state.maxDurationSec - state.elapsedSec);
    const reducedMotion = presentation?.isReducedMotion() ?? false;
    const isUrgent = state.phase === 'running' && (remSec <= 10 || state.endgameSurge);

    ctx.save();
    // Base stage background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    bgGrad.addColorStop(0, theme.bgTop);
    bgGrad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Dynamic ambient radial aura tinted toward current leader
    const ambientHex = presentation?.getAmbientColor() ?? state.teams[0]?.color ?? '#FF4D2E';
    const { r: ar, g: ag, b: ab } = parseHexRgb(ambientHex);
    const ambientGrad = ctx.createRadialGradient(
      STAGE_WIDTH * 0.5,
      ARENA_Y + ARENA_SIZE * 0.5,
      140,
      STAGE_WIDTH * 0.5,
      ARENA_Y + ARENA_SIZE * 0.5,
      780
    );
    ambientGrad.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, ${theme.ambientAlpha})`);
    ambientGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = ambientGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Subtle final-10s urgency border vignette
    if (isUrgent && !reducedMotion) {
      const pulse = 0.08 + Math.abs(Math.sin(state.elapsedSec * 5.2)) * 0.1;
      ctx.strokeStyle = `rgba(255, 77, 46, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, STAGE_WIDTH - 14, STAGE_HEIGHT - 14);
    }

    // Apply camera zoom & deterministic trauma² shake + roll clipped cleanly inside the fixed arena viewport
    const cam = presentation?.getCameraTransform() ?? {
      zoom: 1,
      focusX: ARENA_X + ARENA_SIZE * 0.5,
      focusY: ARENA_Y + ARENA_SIZE * 0.5
    };
    const shake = fx.getShakeOffset();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE, 16);
    ctx.clip();

    const centerX = ARENA_X + ARENA_SIZE * 0.5;
    const centerY = ARENA_Y + ARENA_SIZE * 0.5;
    ctx.translate(centerX + shake.x, centerY + shake.y);
    if (shake.rollRad !== 0) {
      ctx.rotate(shake.rollRad);
    }
    if (cam.zoom > 1.001) {
      const maxPan = Math.max(0, (ARENA_SIZE * (cam.zoom - 1)) / (2 * cam.zoom));
      const clampedFx = Math.max(centerX - maxPan, Math.min(centerX + maxPan, cam.focusX));
      const clampedFy = Math.max(centerY - maxPan, Math.min(centerY + maxPan, cam.focusY));
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-clampedFx, -clampedFy);
    } else {
      ctx.translate(-centerX, -centerY);
    }

    // Sync offscreen dirty-tile grid and blit in 1 drawImage call
    this.syncDirtyGrid(state, theme);

    if (this.gridCanvas) {
      ctx.drawImage(this.gridCanvas, ARENA_X, ARENA_Y);
    } else {
      ctx.fillStyle = theme.arenaBg;
      ctx.fillRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE);
    }

    // 110 ms team-tinted capture wave flash overlay (replaces raw white flash)
    const teamColorBySlot: Record<number, string> = {};
    for (const t of state.teams) {
      teamColorBySlot[t.slot] = t.color;
    }
    const cs = state.grid.cellSize;
    const size = state.grid.size;
    for (let i = 0; i < this.flipTimers.length; i += 1) {
      const t = this.flipTimers[i]!;
      if (t <= 0) {
        continue;
      }
      const frac = t / FLIP_POP_DURATION_SEC;
      const alpha = (1 - easeOutCubic(1 - frac)) * 0.36;
      const owner = state.grid.cells[i]!;
      const col = i % size;
      const row = Math.floor(i / size);
      const baseColor = teamColorBySlot[owner] ?? '#F3F4F6';
      ctx.fillStyle = mixHex(baseColor, '#FFFFFF', 0.48);
      ctx.globalAlpha = alpha;
      ctx.fillRect(ARENA_X + col * cs, ARENA_Y + row * cs, cs, cs);
    }
    ctx.globalAlpha = 1;

    // Power-ups
    for (let i = 0; i < state.powerups.length; i += 1) {
      this.renderPowerup(ctx, state.powerups[i]!, theme, fx, reducedMotion);
    }

    // Capital Cores
    for (let i = 0; i < state.cores.length; i += 1) {
      this.renderCore(ctx, state.cores[i]!, theme, state.elapsedSec, reducedMotion);
    }

    // Corner Turrets with recoil & muzzle flash
    for (let i = 0; i < state.turrets.length; i += 1) {
      const turret = state.turrets[i]!;
      const core = state.cores.find((c) => c.teamSlot === turret.teamSlot);
      if (core && !core.alive) {
        continue;
      }
      const recoil = presentation?.getTurretRecoil(turret.teamSlot) ?? {
        offset: 0,
        muzzleFlash: 0
      };
      ctx.save();
      ctx.translate(turret.x, turret.y);
      ctx.rotate(turret.angleRad);
      const barrelX = 10 - recoil.offset;
      ctx.fillStyle = '#14161B';
      ctx.strokeStyle = turret.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(barrelX, -10, 34, 20, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F3F4F6';
      ctx.beginPath();
      ctx.arc(barrelX + 29, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();

      if (recoil.muzzleFlash > 0 && !reducedMotion) {
        ctx.fillStyle = '#FEF08A';
        ctx.globalAlpha = Math.min(1, recoil.muzzleFlash / 0.08);
        ctx.beginPath();
        ctx.arc(barrelX + 38, 0, 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Pong-Wars Balls
    for (let i = 0; i < state.balls.length; i += 1) {
      const ball = state.balls[i]!;
      const stat = state.stats[ball.teamId];
      const share = stat?.sharePct ?? 50;
      const mood: EyeMood = share < 25 ? 'angry' : share > 55 ? 'lead' : 'normal';
      const isUnderdogBoosted =
        state.scenarioId === 'underdog-comeback' && share < 32 && ball.teamSlot === 1;

      // Velocity trail
      for (let t = 0; t < ball.trail.length; t += 1) {
        const pt = ball.trail[t]!;
        const frac = (t + 1) / (ball.trail.length + 1);
        ctx.fillStyle = ball.color;
        ctx.globalAlpha = frac * 0.28;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ball.radius * (0.45 + 0.42 * frac), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const auraColor =
        ball.pierceTimer > 0
          ? '#22D3EE'
          : ball.giantTimer > 0
            ? '#F59E0B'
            : isUnderdogBoosted
              ? '#FACC15'
              : undefined;

      if (auraColor) {
        fx.drawGlow(ctx, ball.x, ball.y, ball.radius * 2.2, auraColor, 0.55);
      } else {
        fx.drawGlow(ctx, ball.x, ball.y, ball.radius * 1.65, ball.color, 0.28);
      }

      const squash = presentation?.getBallSquash(ball) ?? {
        scaleX: 1,
        scaleY: 1,
        angleRad: 0
      };

      this.renderActorBody(
        ctx,
        ball.x,
        ball.y,
        ball.radius,
        ball.color,
        ball.accentColor,
        ball.avatarUrl,
        ball.emblem,
        ball.vx,
        ball.vy,
        state.showEyes,
        mood,
        auraColor,
        squash
      );
    }

    // Cannon-Wheel Projectiles & Heavy Shells
    for (let i = 0; i < state.projectiles.length; i += 1) {
      const proj = state.projectiles[i]!;
      ctx.save();
      if (proj.isBomb) {
        fx.drawGlow(ctx, proj.x, proj.y, proj.radius * 2.3, theme.accentGold, 0.55);
        ctx.fillStyle = theme.accentGold;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius + 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (proj.power >= 4) {
        fx.drawGlow(ctx, proj.x, proj.y, proj.radius * 1.9, proj.color, 0.36);
      }
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = proj.power > 1 ? 3 : 2;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (proj.power >= 3) {
        ctx.fillStyle = getContrastInk(proj.color);
        ctx.font = '700 14px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(proj.power), proj.x, proj.y + 0.5);
      }
      ctx.restore();
    }

    // Unit Arena actors (RPS shape-coded badges or flexible Swarm Clash units)
    for (let i = 0; i < state.rpsUnits.length; i += 1) {
      const u = state.rpsUnits[i]!;
      if (state.gameMode === 'swarm-clash') {
        this.renderSwarmUnit(ctx, u, state.showEyes);
      } else {
        this.renderRpsUnit(ctx, u);
      }
    }

    // FX layer (shockwaves, additive particles, confetti, WCAG stage flash)
    fx.render(ctx);
    ctx.restore(); // end camera + shake + arena clip

    // Fixed arena outer bezel (stays rock-solid even during zoom & shake)
    ctx.strokeStyle = isUrgent ? '#FF4D2E' : theme.arenaBorder;
    ctx.lineWidth = isUrgent ? 5 : 4;
    ctx.beginPath();
    ctx.roundRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE, 16);
    ctx.stroke();

    // Top Broadcast HUD (single source of truth: y: 16..244)
    const roundedShares = this.getRoundedShareMap(state);
    this.renderTopHud(ctx, state, theme, roundedShares, presentation);

    // Dock Strips (Wheels in cannon-wheel; Team Strip in top HUD / clean goal pill below for others)
    if (state.gameMode === 'cannon-wheel') {
      for (let i = 0; i < state.wheels.length; i += 1) {
        const wheel = state.wheels[i]!;
        const team = state.teams.find((t) => t.slot === wheel.teamSlot);
        if (team) {
          renderWheel(ctx, wheel, team, theme, roundedShares[team.id]);
        }
      }
    } else {
      this.renderBottomStatusPill(ctx, state, theme);
    }

    // Non-blocking Lead-Change Ribbon & Surge Banner
    this.renderDynamicRibbons(ctx, state, theme, presentation);

    // Live Opening Hook Overlay (<= 0.95 s, transparent over active arena)
    this.renderOpeningHook(ctx, theme, presentation);

    // Victory overlay banner
    if (state.phase === 'finished' && state.summary) {
      this.renderVictoryBanner(ctx, state, theme, roundedShares, presentation);
    }

    // Floating world & wheel popups sit cleanly on top
    fx.renderPopups(ctx);

    ctx.restore();
  }

  private renderActorBody(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    accentColor: string | undefined,
    avatarUrl: string | undefined,
    emblem: TeamConfig['emblem'],
    vx: number,
    vy: number,
    showEyes: boolean,
    mood: EyeMood,
    auraColor?: string,
    squash?: { scaleX: number; scaleY: number; angleRad: number }
  ): void {
    ctx.save();

    // Soft drop shadow for figure-ground pop over matching territory tiles
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 4, radius + 2, 0, Math.PI * 2);
    ctx.fill();

    if (squash && (squash.scaleX !== 1 || squash.scaleY !== 1)) {
      ctx.translate(x, y);
      ctx.rotate(squash.angleRad);
      ctx.scale(squash.scaleX, squash.scaleY);
      ctx.rotate(-squash.angleRad);
      ctx.translate(-x, -y);
    }

    if (auraColor) {
      ctx.strokeStyle = auraColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    const avatarImg = this.avatars.get(avatarUrl);
    if (avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(avatarImg, x - radius, y - radius, radius * 2, radius * 2);
      ctx.restore();
    } else {
      const grad = ctx.createRadialGradient(
        x - radius * 0.3,
        y - radius * 0.3,
        radius * 0.12,
        x,
        y,
        radius
      );
      grad.addColorStop(0, accentColor ?? '#F3F4F6');
      grad.addColorStop(0.6, color);
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      if (!showEyes) {
        drawProceduralEmblem(ctx, emblem, x, y, radius * 0.9, '#F3F4F6');
      }
    }

    // High-contrast double rim: bright outer + crisp dark inner
    ctx.strokeStyle = '#F3F4F6';
    ctx.lineWidth = Math.max(2.4, radius * 0.14);
    ctx.beginPath();
    ctx.arc(x, y, radius + 1.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#0D0E11';
    ctx.lineWidth = Math.max(2, radius * 0.12);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();

    if (showEyes) {
      drawExpressiveEyes(ctx, x, y, radius, vx, vy, mood);
    }

    ctx.restore();
  }

  private traceRpsUnitShape(
    ctx: CanvasRenderingContext2D,
    emblem: SimState['rpsUnits'][number]['emblem'],
    x: number,
    y: number,
    r: number
  ): void {
    ctx.beginPath();
    if (emblem === 'rock') {
      const hexR = r * 1.06;
      for (let i = 0; i < 6; i += 1) {
        const a = (i * Math.PI) / 3 - Math.PI / 6;
        const px = x + Math.cos(a) * hexR;
        const py = y + Math.sin(a) * hexR;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      return;
    }
    if (emblem === 'paper') {
      const half = r * 0.88;
      ctx.roundRect(x - half, y - half, half * 2, half * 2, r * 0.28);
      return;
    }
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  private renderRpsUnit(ctx: CanvasRenderingContext2D, u: SimState['rpsUnits'][number]): void {
    ctx.save();
    const r = u.radius;

    // Ground shadow matching distinct unit silhouette
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    this.traceRpsUnitShape(ctx, u.emblem, u.x + 1.5, u.y + 3, r + 1.5);
    ctx.fill();

    const avatarImg = this.avatars.get(u.avatarUrl);
    if (avatarImg) {
      ctx.save();
      this.traceRpsUnitShape(ctx, u.emblem, u.x, u.y, r);
      ctx.clip();
      ctx.drawImage(avatarImg, u.x - r, u.y - r, r * 2, r * 2);
      ctx.restore();
    } else {
      // Vibrant team-colored body with distinct outer silhouette + crisp contrast emblem
      ctx.fillStyle = u.convertFlash > 0 ? mixHex(u.color, '#FFFFFF', 0.35) : u.color;
      this.traceRpsUnitShape(ctx, u.emblem, u.x, u.y, r);
      ctx.fill();

      ctx.strokeStyle = '#0D0E11';
      ctx.lineWidth = 3;
      this.traceRpsUnitShape(ctx, u.emblem, u.x, u.y, r);
      ctx.stroke();

      drawProceduralEmblem(ctx, u.emblem, u.x, u.y, r * 1.12, getContrastInk(u.color));
    }

    if (u.convertFlash > 0) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.5;
      this.traceRpsUnitShape(ctx, u.emblem, u.x, u.y, r + 4);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 1.8;
      this.traceRpsUnitShape(ctx, u.emblem, u.x, u.y, r + 1);
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderSwarmUnit(
    ctx: CanvasRenderingContext2D,
    u: SimState['rpsUnits'][number],
    showEyes: boolean
  ): void {
    ctx.save();
    const r = u.radius;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.arc(u.x + 1.5, u.y + 3, r + 1.5, 0, Math.PI * 2);
    ctx.fill();

    const avatarImg = this.avatars.get(u.avatarUrl);
    if (avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(u.x, u.y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(avatarImg, u.x - r, u.y - r, r * 2, r * 2);
      ctx.restore();
    } else {
      const bodyColor =
        u.hitFlash && u.hitFlash > 0
          ? mixHex(u.color, '#FFFFFF', 0.42)
          : u.convertFlash > 0
            ? mixHex(u.color, '#FFFFFF', 0.32)
            : u.color;
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(u.x, u.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#0D0E11';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(u.x, u.y, r, 0, Math.PI * 2);
      ctx.stroke();

      if (!showEyes) {
        drawProceduralEmblem(ctx, u.emblem, u.x, u.y, r * 1.05, getContrastInk(u.color));
      }
    }

    if (showEyes) {
      drawExpressiveEyes(ctx, u.x, u.y, r, u.vx, u.vy, 'normal');
    }

    if (u.convertFlash > 0) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(u.x, u.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(u.x, u.y, r + 1, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle HP arc shown ONLY when multi-HP (unitHp >= 2) is active
    const maxHp = u.maxHp ?? 1;
    if (maxHp > 1) {
      const hp = Math.max(0, Math.min(maxHp, u.hp ?? maxHp));
      const arcR = r + 4.5;
      ctx.strokeStyle = 'rgba(13, 14, 17, 0.72)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(u.x, u.y, arcR, 0, Math.PI * 2);
      ctx.stroke();

      if (hp > 0) {
        ctx.strokeStyle = hp === 1 ? '#FACC15' : '#F3F4F6';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(u.x, u.y, arcR, -Math.PI * 0.5, -Math.PI * 0.5 + (hp / maxHp) * Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private renderCore(
    ctx: CanvasRenderingContext2D,
    core: CoreEntity,
    theme: TerritoryTheme,
    elapsedSec: number,
    reducedMotion: boolean
  ): void {
    ctx.save();
    if (!core.alive) {
      ctx.globalAlpha = 0.24;
    }

    const r = core.radius;
    const hpFrac = core.maxHp > 0 ? Math.max(0, core.hp / core.maxHp) : 0;
    const hpMode = resolveHpDisplayMode({
      avatarUrl: core.avatarUrl,
      hpDisplay: core.hpDisplay
    });

    if (core.alive && hpFrac <= 0.35 && !reducedMotion) {
      const pulse = 0.4 + Math.abs(Math.sin(elapsedSec * 7)) * 0.55;
      ctx.strokeStyle = `rgba(255, 77, 46, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(core.x, core.y, r + 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    const avatarImg = this.avatars.get(core.avatarUrl);
    if (avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(core.x, core.y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(avatarImg, core.x - r, core.y - r, r * 2, r * 2);
      ctx.restore();
    } else {
      ctx.fillStyle = core.hitFlash > 0 ? '#FFFFFF' : core.color;
      ctx.beginPath();
      ctx.arc(core.x, core.y, r, 0, Math.PI * 2);
      ctx.fill();
      if (hpMode !== 'center') {
        drawProceduralEmblem(ctx, core.emblem, core.x, core.y, r * 0.85, getContrastInk(core.color));
      }
    }

    ctx.strokeStyle = core.hitFlash > 0 ? '#FFFFFF' : '#F3F4F6';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(core.x, core.y, r, 0, Math.PI * 2);
    ctx.stroke();

    if (core.alive && hpMode === 'ring') {
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(core.x, core.y, r + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpFrac);
      ctx.stroke();
    }

    if (core.alive && hpMode === 'center') {
      ctx.fillStyle = getContrastInk(core.color);
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(core.hp), core.x, core.y + 1);
    } else if (core.alive) {
      // Legible high-contrast HP pill below/above core
      const placeAbove = core.y > ARENA_Y + ARENA_SIZE * 0.5;
      const badgeY = placeAbove ? core.y - r - 18 : core.y + r + 18;
      ctx.fillStyle = theme.pillBg;
      ctx.strokeStyle = core.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(core.x - 28, badgeY - 14, 56, 28, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F3F4F6';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(core.hp), core.x, badgeY + 0.5);
    }

    ctx.restore();
  }

  private renderPowerup(
    ctx: CanvasRenderingContext2D,
    pu: PowerupEntity,
    theme: TerritoryTheme,
    fx: FxSystem,
    reducedMotion: boolean
  ): void {
    const pulse = reducedMotion ? 1 : 1 + Math.sin(pu.ageSec * 5.5) * 0.08;
    const r = pu.radius * pulse;
    const colorMap: Record<PowerupKind, string> = {
      bomb: '#FF4D2E',
      split: '#10B981',
      pierce: '#22D3EE',
      giant: theme.accentGold
    };
    const col = colorMap[pu.kind];

    fx.drawGlow(ctx, pu.x, pu.y, r * 2.1, col, 0.45);

    ctx.save();
    // Rotating outer dashed halo
    ctx.save();
    ctx.translate(pu.x, pu.y);
    if (!reducedMotion) {
      ctx.rotate(pu.ageSec * 1.6);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = theme.pillBg;
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(pu.x, pu.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    drawPowerupGlyph(ctx, pu.kind, pu.x, pu.y, r, col);

    // Self-explanatory micro-label pill underneath
    const tag = POWERUP_SHORT_LABEL[pu.kind];
    ctx.font = '700 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0B1020';
    ctx.lineWidth = 5;
    ctx.strokeText(tag, pu.x, pu.y + r + 15);
    ctx.fillStyle = '#F3F4F6';
    ctx.fillText(tag, pu.x, pu.y + r + 15);

    ctx.restore();
  }

  private renderTopHud(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme,
    roundedShares: Record<string, number>,
    presentation?: PresentationDirector
  ): void {
    ctx.save();

    const modeTitle =
      state.gameMode === 'cannon-wheel'
        ? 'ÇARK TOPÇUSU'
        : state.gameMode === 'rps-arena'
          ? 'TAŞ · KAĞIT · MAKAS'
          : state.gameMode === 'swarm-clash'
            ? 'SÜRÜ SAVAŞI'
            : 'BÖLGE SAVAŞI';

    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 28px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(modeTitle, ARENA_X, 46);

    // Optional live context badge beside mode title
    const contextBadge = state.endgameSurge
      ? state.gameMode === 'rps-arena'
        ? 'SON 2 GRUP!'
        : state.gameMode === 'swarm-clash'
          ? 'SON DÜZLÜK!'
          : 'SICAK CEPHE!'
      : state.scenarioId === 'underdog-comeback'
        ? '%12 GERİ DÖNÜŞ'
        : '';

    if (contextBadge) {
      const badgeColor = state.endgameSurge ? '#FF4D2E' : theme.accentGold;
      const modeW = ctx.measureText(modeTitle).width;
      const bx = ARENA_X + modeW + 16;
      ctx.font = '700 18px "Chakra Petch", sans-serif';
      const bw = ctx.measureText(contextBadge).width + 22;
      ctx.fillStyle = badgeColor;
      ctx.beginPath();
      ctx.roundRect(bx, 30, bw, 32, 9);
      ctx.fill();
      ctx.fillStyle = getContrastInk(badgeColor);
      ctx.textAlign = 'center';
      ctx.fillText(contextBadge, bx + bw * 0.5, 47);
    }

    // Remaining time pill (larger 36-40px tabular readout; tenths in final 10 s)
    const remSec = Math.max(0, state.maxDurationSec - state.elapsedSec);
    const isFinal10 = state.phase === 'running' && remSec <= 10;
    let timerText: string;
    if (isFinal10) {
      timerText = remSec.toFixed(1).padStart(4, '0');
    } else {
      const ceilSec = Math.ceil(remSec);
      const mins = Math.floor(ceilSec / 60);
      const secs = String(ceilSec % 60).padStart(2, '0');
      timerText = `${mins}:${secs}`;
    }

    ctx.fillStyle = theme.hudCardBg;
    ctx.strokeStyle = isFinal10 || state.endgameSurge ? '#FF4D2E' : theme.hudBorder;
    ctx.lineWidth = isFinal10 ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(ARENA_X + ARENA_SIZE - 166, 20, 166, 52, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isFinal10 ? '#FF4D2E' : theme.textPrimary;
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(timerText, ARENA_X + ARENA_SIZE - 83, 47);

    // 48 px tall 100% stacked domination bar with ghost trail, 50% edge notches, inline % & perched crown
    const barX = ARENA_X;
    const barY = 92;
    const barW = ARENA_SIZE;
    const barH = 48;

    ctx.fillStyle = '#14161B';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 12);
    ctx.fill();

    const isUnitArena = isUnitArenaMode(state.gameMode);
    const segments = state.teams.map((t) => {
      const fallbackVal = isUnitArena
        ? ((state.stats[t.id]?.unitCount ?? 0) / Math.max(1, state.rpsUnits.length)) * 100
        : state.stats[t.id]?.sharePct ?? 0;
      const disp = presentation ? presentation.getDisplayShare(t.id) : fallbackVal;
      const ghost = presentation ? presentation.getGhostShare(t.id) : disp;
      return { team: t, disp, ghost };
    });

    const totalDisp = segments.reduce((acc, s) => acc + Math.max(0, s.disp), 0);
    const norm = totalDisp > 0 ? totalDisp : 100;
    const leaderId = presentation?.getLeaderId() || state.teams[0]?.id || '';

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 12);
    ctx.clip();

    // Delayed ghost-bar underlay showing recent territory losses
    let ghostCursor = barX;
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i]!;
      const gw = (Math.max(0, seg.ghost) / norm) * barW;
      if (gw > 0.5) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(ghostCursor, barY, gw + 0.5, barH);
        ghostCursor += (Math.max(0, seg.disp) / norm) * barW;
      }
    }

    let cursorX = barX;
    let leaderSegCenterX = barX + barW * 0.25;
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i]!;
      const segW = (Math.max(0, seg.disp) / norm) * barW;
      if (segW > 0.5) {
        ctx.fillStyle = seg.team.color;
        ctx.fillRect(cursorX, barY, segW + 0.5, barH);

        if (seg.team.id === leaderId) {
          leaderSegCenterX = cursorX + segW * 0.5;
        }

        const pctNum = roundedShares[seg.team.id] ?? 0;
        if (segW >= 96) {
          ctx.fillStyle = getContrastInk(seg.team.color);
          ctx.font = '700 24px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const label = isUnitArena
            ? `${state.stats[seg.team.id]?.unitCount ?? 0}`
            : `%${pctNum}`;
          ctx.fillText(label, cursorX + segW * 0.5, barY + barH * 0.5 + 1);
        }

        cursorX += segW;
      }
    }

    // 50% midpoint edge notches (never cross center numerals)
    ctx.fillStyle = 'rgba(13, 14, 17, 0.72)';
    ctx.fillRect(barX + barW * 0.5 - 1.5, barY, 3, 8);
    ctx.fillRect(barX + barW * 0.5 - 1.5, barY + barH - 8, 3, 8);
    ctx.restore();

    ctx.strokeStyle = theme.hudBorder;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 12);
    ctx.stroke();

    // Leader crown perched cleanly above the leading segment
    drawCrownIcon(ctx, Math.max(barX + 24, Math.min(barX + barW - 24, leaderSegCenterX)), barY - 10, 22);

    // Single-source compact Team Strip below domination bar (skip in cannon-wheel where wheels dock at y=288)
    if (state.gameMode !== 'cannon-wheel') {
      this.renderSingleRowTeamStrip(ctx, state, theme, roundedShares, leaderId);
    }

    ctx.restore();
  }

  private renderSingleRowTeamStrip(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme,
    roundedShares: Record<string, number>,
    leaderId: string
  ): void {
    const teams = state.teams;
    const count = teams.length;
    if (count === 0) {
      return;
    }

    const gap = 16;
    const cardW = (ARENA_SIZE - gap * (count - 1)) / count;
    const cardH = 112;
    const cardY = 166;

    for (let i = 0; i < count; i += 1) {
      const team = teams[i]!;
      const x = ARENA_X + i * (cardW + gap);
      const stat = state.stats[team.id];
      const isLeader = team.id === leaderId;
      const pctNum = roundedShares[team.id] ?? 0;

      ctx.fillStyle = theme.hudCardBg;
      ctx.strokeStyle = isLeader ? team.color : theme.hudBorder;
      ctx.lineWidth = isLeader ? 3 : 2;
      ctx.beginPath();
      ctx.roundRect(x, cardY, cardW, cardH, 16);
      ctx.fill();
      ctx.stroke();

      const badgeR = count >= 4 ? 22 : count === 3 ? 26 : 32;
      const badgeCx = x + badgeR + (count >= 4 ? 12 : 18);
      const badgeCy = cardY + cardH * 0.5;
      const avatarImg = this.avatars.get(team.avatarUrl);
      if (avatarImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(avatarImg, badgeCx - badgeR, badgeCy - badgeR, badgeR * 2, badgeR * 2);
        ctx.restore();
      } else {
        ctx.fillStyle = team.color;
        ctx.beginPath();
        ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
        ctx.fill();
        drawProceduralEmblem(
          ctx,
          team.emblem,
          badgeCx,
          badgeCy,
          badgeR * 0.85,
          getContrastInk(team.color)
        );
      }
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
      ctx.stroke();

      const textX = badgeCx + badgeR + (count >= 4 ? 10 : 16);
      const maxTextW = Math.max(54, x + cardW - textX - 10);
      ctx.fillStyle = theme.textPrimary;
      ctx.font =
        count >= 4
          ? '700 18px "Chakra Petch", sans-serif'
          : count === 3
            ? '700 22px "Chakra Petch", sans-serif'
            : '700 25px "Chakra Petch", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(team.label.slice(0, 12), textX, cardY + 34, maxTextW);

      const unitArena = isUnitArenaMode(state.gameMode);
      const metric = unitArena ? `${stat?.unitCount ?? 0} br · %${pctNum}` : `%${pctNum}`;
      ctx.fillStyle = team.color;
      ctx.font = unitArena
        ? count >= 4
          ? '700 19px "JetBrains Mono", monospace'
          : '700 24px "JetBrains Mono", monospace'
        : count >= 4
          ? '700 26px "JetBrains Mono", monospace'
          : '700 34px "JetBrains Mono", monospace';
      ctx.fillText(metric, textX, cardY + 76, maxTextW);
    }
  }

  private renderBottomStatusPill(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme
  ): void {
    ctx.save();
    const pillW = 680;
    const pillH = 60;
    const pillX = (STAGE_WIDTH - pillW) / 2;
    const pillY = 1388;

    const underdogActive =
      state.scenarioId === 'underdog-comeback' &&
      (state.stats['team-1']?.sharePct ?? 50) < 32;

    ctx.fillStyle = theme.hudCardBg;
    ctx.strokeStyle = state.endgameSurge || underdogActive ? '#FF4D2E' : theme.hudBorder;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 14);
    ctx.fill();
    ctx.stroke();

    let statusText: string;
    if (state.gameMode === 'rps-arena') {
      statusText = state.endgameSurge
        ? 'SON 2 GRUP: HIZ ARTIŞI AKTİF!'
        : 'TAŞ > MAKAS > KAĞIT > TAŞ';
    } else if (state.gameMode === 'swarm-clash') {
      const hpTag = state.unitHp <= 1 ? 'TEK DOKUNUŞ' : `${state.unitHp} CAN`;
      const ruleTag = state.rpsRule === 'conversion' ? 'DÖNÜŞTÜRME' : 'ELEME';
      statusText = state.endgameSurge
        ? 'SON DÜZLÜK: HIZ ARTIŞI AKTİF!'
        : `${hpTag} · ${ruleTag}`;
    } else if (state.endgameSurge) {
      statusText = `SICAK CEPHE! HIZ +28% · HEDEF %${state.effectiveDominationPct}`;
    } else if (underdogActive) {
      statusText = `GERİ DÖNÜŞ HIZI AKTİF · HEDEF %${state.effectiveDominationPct}`;
    } else {
      statusText = `HEDEF HAKİMİYET: %${state.effectiveDominationPct}`;
    }

    ctx.fillStyle = state.endgameSurge || underdogActive ? '#FACC15' : theme.textPrimary;
    ctx.font = '700 24px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(statusText, STAGE_WIDTH / 2, pillY + pillH / 2 + 1, pillW - 32);
    ctx.restore();
  }

  private renderDynamicRibbons(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme,
    presentation?: PresentationDirector
  ): void {
    if (!presentation || state.phase !== 'running') {
      return;
    }

    const lead = presentation.getLeadBanner();
    if (lead.active) {
      ctx.save();
      ctx.globalAlpha = lead.alpha;
      const cx = STAGE_WIDTH / 2;
      const cy = 362;
      ctx.translate(cx, cy);
      ctx.scale(lead.scale, lead.scale);

      const text = `YENİ LİDER: ${lead.label.toUpperCase()}!`;
      ctx.font = '700 26px "Chakra Petch", sans-serif';
      const w = Math.min(720, ctx.measureText(text).width + 64);
      ctx.fillStyle = theme.pillBg;
      ctx.strokeStyle = lead.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -24, w, 48, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = lead.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 0, 1);
      ctx.restore();
      return;
    }

    const surge = presentation.getSurgeBanner();
    if (surge.active) {
      ctx.save();
      ctx.globalAlpha = surge.alpha;
      const text =
        state.gameMode === 'rps-arena'
          ? 'SON 2 GRUP · HIZLANMA!'
          : state.gameMode === 'swarm-clash'
            ? 'SON DÜZLÜK · HIZLANMA!'
            : 'SON DÜZLÜK · HIZ +28%!';
      ctx.font = '700 26px "Chakra Petch", sans-serif';
      const w = Math.min(720, ctx.measureText(text).width + 64);
      ctx.fillStyle = theme.pillBg;
      ctx.strokeStyle = '#FF4D2E';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(STAGE_WIDTH / 2 - w / 2, 338, w, 48, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, STAGE_WIDTH / 2, 363);
      ctx.restore();
    }
  }

  private renderOpeningHook(
    ctx: CanvasRenderingContext2D,
    theme: TerritoryTheme,
    presentation?: PresentationDirector
  ): void {
    const intro = presentation?.getIntroState();
    if (!intro || !intro.active) {
      return;
    }

    ctx.save();
    ctx.globalAlpha = intro.alpha;
    ctx.translate(STAGE_WIDTH / 2, ARENA_Y + 260);
    ctx.scale(intro.scale, intro.scale);

    ctx.fillStyle = theme.pillBg;
    ctx.strokeStyle = theme.accentGold;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(-340, -68, 680, 136, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F3F4F6';
    ctx.font = '700 44px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(intro.title, 0, -14, 620);

    ctx.fillStyle = theme.accentGold;
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('RENGİNİ SEÇ — KİM KAZANACAK?', 0, 34, 620);
    ctx.restore();
  }

  private renderVictoryBanner(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme,
    roundedShares: Record<string, number>,
    presentation?: PresentationDirector
  ): void {
    const summary = state.summary;
    if (!summary) {
      return;
    }

    const prog = presentation?.getVictoryProgress() ?? {
      cardScale: 1,
      dimAlpha: 0.58,
      countFrac: 1
    };

    ctx.save();
    ctx.fillStyle = `rgba(13, 14, 17, ${prog.dimAlpha.toFixed(3)})`;
    ctx.fillRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE);

    const cardW = 780;
    const cardH = 470;
    const cx = STAGE_WIDTH / 2;
    const cy = ARENA_Y + ARENA_SIZE / 2;

    ctx.translate(cx, cy);
    ctx.scale(prog.cardScale, prog.cardScale);
    ctx.translate(-cx, -cy);

    const cardX = cx - cardW / 2;
    const cardY = cy - cardH / 2;

    ctx.fillStyle = '#14161B';
    ctx.strokeStyle = summary.winnerColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 26);
    ctx.fill();
    ctx.stroke();

    // Crown + winner badge
    drawCrownIcon(ctx, cx, cardY + 54, 44, '#FACC15');

    ctx.fillStyle = theme.accentGold;
    ctx.font = '700 22px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZAFER', cx, cardY + 94);

    ctx.fillStyle = summary.winnerColor;
    ctx.font = '700 66px "Chakra Petch", sans-serif';
    ctx.fillText(summary.winnerLabel.toUpperCase(), cx, cardY + 154, cardW - 64);

    const winnerPct = roundedShares[summary.winnerId] ?? Math.round(summary.winnerSharePct);
    const reasonText =
      summary.reason === 'last_core'
        ? 'Son Merkez Ayakta'
        : summary.reason === 'last_faction'
          ? 'Tek Grup Kaldı'
          : summary.reason === 'domination'
            ? `Alan Hakimiyeti (%${winnerPct})`
            : `Süre Sonu Lideri (%${winnerPct})`;

    ctx.fillStyle = theme.textSecondary;
    ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(reasonText, cx, cardY + 214, cardW - 64);

    // Compact highlight stat pill
    const leadChanges = presentation?.getLeadChanges() ?? 0;
    const statLabel =
      leadChanges > 0
        ? `SÜRE: ${summary.durationSec.toFixed(1)} SN  ·  LİDER DEĞİŞİMİ: ${leadChanges}`
        : `MAÇ SÜRESİ: ${summary.durationSec.toFixed(1)} SN`;

    ctx.fillStyle = '#1B1E26';
    ctx.strokeStyle = '#2E3342';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx - 230, cardY + 244, 460, 40, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(statLabel, cx, cardY + 265);

    // Final standings strip with animated count-up
    const rowY = cardY + 340;
    const count = summary.standings.length;
    const colW = (cardW - 80) / Math.max(1, count);
    for (let i = 0; i < count; i += 1) {
      const st = summary.standings[i]!;
      const colCx = cardX + 40 + colW * i + colW * 0.5;
      ctx.fillStyle = st.color;
      ctx.font = '700 24px "Chakra Petch", sans-serif';
      ctx.fillText(`${i + 1}. ${st.label}`, colCx, rowY, colW - 14);

      const finalPct = roundedShares[st.teamId] ?? Math.round(st.sharePct);
      const dispPct = Math.round(finalPct * prog.countFrac);
      const dispUnits = Math.round(st.unitCount * prog.countFrac);
      ctx.fillStyle = theme.textPrimary;
      ctx.font = '700 28px "JetBrains Mono", monospace';
      ctx.fillText(
        isUnitArenaMode(state.gameMode) ? `${dispUnits} br` : `%${dispPct}`,
        colCx,
        rowY + 42,
        colW - 14
      );
    }

    ctx.restore();
  }
}
