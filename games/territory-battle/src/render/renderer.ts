import { resolveHpDisplayMode } from '@games/core';
import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  CELL_NEUTRAL,
  CELL_WALL,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type CoreEntity,
  type PowerupEntity,
  type SimState,
  type TeamConfig
} from '../sim';
import {
  AvatarCache,
  drawExpressiveEyes,
  drawProceduralEmblem,
  type EyeMood
} from './assets';
import type { FxSystem } from './particles';
import { getTerritoryTheme, type TerritoryTheme } from './themes';
import { renderWheel } from './wheels';

const FLIP_POP_DURATION_SEC = 0.18;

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
    gCtx.lineWidth = Math.max(1.5, cs * 0.07);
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

  render(ctx: CanvasRenderingContext2D, state: SimState, fx: FxSystem): void {
    const theme = getTerritoryTheme(state.themeId);

    ctx.save();
    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    bgGrad.addColorStop(0, theme.bgTop);
    bgGrad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Apply micro screen shake only to the arena stage
    const shake = fx.getShakeOffset();
    ctx.save();
    ctx.translate(shake.x, shake.y);

    // Sync offscreen dirty-tile grid and blit in 1 drawImage call
    this.syncDirtyGrid(state, theme);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE, 14);
    ctx.clip();

    if (this.gridCanvas) {
      ctx.drawImage(this.gridCanvas, ARENA_X, ARENA_Y);
    } else {
      ctx.fillStyle = theme.arenaBg;
      ctx.fillRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE);
    }

    // 180 ms tile capture flash overlay
    const cs = state.grid.cellSize;
    const size = state.grid.size;
    for (let i = 0; i < this.flipTimers.length; i += 1) {
      const t = this.flipTimers[i]!;
      if (t <= 0) {
        continue;
      }
      const alpha = (t / FLIP_POP_DURATION_SEC) * 0.34;
      const col = i % size;
      const row = Math.floor(i / size);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.fillRect(ARENA_X + col * cs, ARENA_Y + row * cs, cs, cs);
    }

    // Power-ups
    for (let i = 0; i < state.powerups.length; i += 1) {
      this.renderPowerup(ctx, state.powerups[i]!, theme);
    }

    // Capital Cores
    for (let i = 0; i < state.cores.length; i += 1) {
      this.renderCore(ctx, state.cores[i]!, theme);
    }

    // Corner Turrets
    for (let i = 0; i < state.turrets.length; i += 1) {
      const turret = state.turrets[i]!;
      const core = state.cores.find((c) => c.teamSlot === turret.teamSlot);
      if (core && !core.alive) {
        continue;
      }
      ctx.save();
      ctx.translate(turret.x, turret.y);
      ctx.rotate(turret.angleRad);
      ctx.fillStyle = '#14161B';
      ctx.strokeStyle = turret.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(10, -9, 32, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F3F4F6';
      ctx.beginPath();
      ctx.arc(38, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pong-Wars Balls
    for (let i = 0; i < state.balls.length; i += 1) {
      const ball = state.balls[i]!;
      const stat = state.stats[ball.teamId];
      const mood: EyeMood =
        (stat?.sharePct ?? 50) < 25 ? 'angry' : (stat?.sharePct ?? 50) > 55 ? 'lead' : 'normal';

      // Velocity trail
      for (let t = 0; t < ball.trail.length; t += 1) {
        const pt = ball.trail[t]!;
        const frac = (t + 1) / (ball.trail.length + 1);
        ctx.fillStyle = ball.color;
        ctx.globalAlpha = frac * 0.22;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ball.radius * (0.45 + 0.4 * frac), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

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
        ball.pierceTimer > 0 ? '#22D3EE' : ball.giantTimer > 0 ? '#F59E0B' : undefined
      );
    }

    // Cannon-Wheel Projectiles & Heavy Shells
    for (let i = 0; i < state.projectiles.length; i += 1) {
      const proj = state.projectiles[i]!;
      ctx.save();
      if (proj.isBomb) {
        ctx.fillStyle = theme.accentGold;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, proj.radius + 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = proj.color;
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = proj.power > 1 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (proj.power >= 3) {
        ctx.fillStyle = '#0D0E11';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(proj.power), proj.x, proj.y + 0.5);
      }
      ctx.restore();
    }

    // RPS Arena Units
    for (let i = 0; i < state.rpsUnits.length; i += 1) {
      const u = state.rpsUnits[i]!;
      this.renderActorBody(
        ctx,
        u.x,
        u.y,
        u.radius,
        u.color,
        u.accentColor,
        u.avatarUrl,
        u.emblem,
        u.vx,
        u.vy,
        state.showEyes,
        state.endgameSurge ? 'angry' : 'normal',
        u.convertFlash > 0 ? '#F3F4F6' : undefined
      );
    }

    // FX layer
    fx.render(ctx);
    ctx.restore(); // end arena clip

    // Arena outer bezel
    ctx.strokeStyle = theme.arenaBorder;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE, 14);
    ctx.stroke();

    ctx.restore(); // end shake

    // Top HUD (y: 0..176)
    this.renderTopHud(ctx, state, theme);

    // Top & Bottom Dock Strips (Wheels in cannon-wheel, Team badges otherwise)
    if (state.gameMode === 'cannon-wheel') {
      for (let i = 0; i < state.wheels.length; i += 1) {
        const wheel = state.wheels[i]!;
        const team = state.teams.find((t) => t.slot === wheel.teamSlot);
        if (team) {
          renderWheel(ctx, wheel, team, theme);
        }
      }
    } else {
      this.renderTeamDocks(ctx, state, theme);
    }

    // Victory overlay banner
    if (state.phase === 'finished' && state.summary) {
      this.renderVictoryBanner(ctx, state, theme);
    }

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
    auraColor?: string
  ): void {
    ctx.save();

    if (auraColor) {
      ctx.strokeStyle = auraColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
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
        radius * 0.15,
        x,
        y,
        radius
      );
      grad.addColorStop(0, accentColor ?? '#F3F4F6');
      grad.addColorStop(0.65, color);
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      if (!showEyes) {
        drawProceduralEmblem(ctx, emblem, x, y, radius * 0.9, '#F3F4F6');
      }
    }

    ctx.strokeStyle = '#0D0E11';
    ctx.lineWidth = Math.max(2, radius * 0.14);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();

    if (showEyes) {
      drawExpressiveEyes(ctx, x, y, radius, vx, vy, mood);
    }

    ctx.restore();
  }

  private renderCore(
    ctx: CanvasRenderingContext2D,
    core: CoreEntity,
    theme: TerritoryTheme
  ): void {
    ctx.save();
    if (!core.alive) {
      ctx.globalAlpha = 0.28;
    }

    const r = core.radius;
    const hpFrac = core.maxHp > 0 ? Math.max(0, core.hp / core.maxHp) : 0;
    const hpMode = resolveHpDisplayMode({
      avatarUrl: core.avatarUrl,
      hpDisplay: core.hpDisplay
    });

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
        drawProceduralEmblem(ctx, core.emblem, core.x, core.y, r * 0.85, '#0D0E11');
      }
    }

    ctx.strokeStyle = core.hitFlash > 0 ? '#FFFFFF' : '#0D0E11';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(core.x, core.y, r, 0, Math.PI * 2);
    ctx.stroke();

    if (core.alive && hpMode === 'ring') {
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(core.x, core.y, r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpFrac);
      ctx.stroke();
    }

    if (core.alive && hpMode === 'center') {
      ctx.fillStyle = '#0D0E11';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(core.hp), core.x, core.y + 1);
    } else if (core.alive) {
      // Compact pill badge below/above core
      const badgeY = core.y + r + 14;
      ctx.fillStyle = theme.hudCardBg;
      ctx.strokeStyle = core.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(core.x - 22, badgeY - 10, 44, 20, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F3F4F6';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(core.hp), core.x, badgeY + 0.5);
    }

    ctx.restore();
  }

  private renderPowerup(
    ctx: CanvasRenderingContext2D,
    pu: PowerupEntity,
    theme: TerritoryTheme
  ): void {
    const pulse = 1 + Math.sin(pu.ageSec * 5) * 0.08;
    const r = pu.radius * pulse;
    const colorMap: Record<PowerupEntity['kind'], string> = {
      bomb: '#FF4D2E',
      split: '#10B981',
      pierce: '#22D3EE',
      giant: theme.accentGold
    };
    const col = colorMap[pu.kind];

    ctx.save();
    ctx.fillStyle = theme.hudCardBg;
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(pu.x, pu.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (pu.kind === 'bomb') {
      ctx.beginPath();
      ctx.arc(pu.x, pu.y + 2, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(pu.x + r * 0.15, pu.y - r * 0.35);
      ctx.lineTo(pu.x + r * 0.42, pu.y - r * 0.62);
      ctx.stroke();
    } else if (pu.kind === 'split') {
      ctx.beginPath();
      ctx.arc(pu.x - r * 0.25, pu.y, r * 0.22, 0, Math.PI * 2);
      ctx.arc(pu.x + r * 0.25, pu.y, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (pu.kind === 'pierce') {
      ctx.beginPath();
      ctx.moveTo(pu.x - r * 0.45, pu.y);
      ctx.lineTo(pu.x + r * 0.45, pu.y);
      ctx.moveTo(pu.x + r * 0.12, pu.y - r * 0.32);
      ctx.lineTo(pu.x + r * 0.45, pu.y);
      ctx.lineTo(pu.x + r * 0.12, pu.y + r * 0.32);
      ctx.stroke();
    } else {
      // giant
      ctx.beginPath();
      ctx.arc(pu.x, pu.y, r * 0.48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pu.x, pu.y, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private renderTopHud(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme
  ): void {
    ctx.save();

    const modeTitle =
      state.gameMode === 'cannon-wheel'
        ? 'ÇARK TOPÇUSU'
        : state.gameMode === 'rps-arena'
          ? 'TAŞ · KAĞIT · MAKAS'
          : 'BÖLGE SAVAŞI';

    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 28px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(modeTitle, ARENA_X, 54);

    // Remaining time pill
    const remSec = Math.max(0, Math.ceil(state.maxDurationSec - state.elapsedSec));
    const mins = Math.floor(remSec / 60);
    const secs = String(remSec % 60).padStart(2, '0');
    const timerText = `${mins}:${secs}`;

    ctx.fillStyle = theme.hudCardBg;
    ctx.strokeStyle = state.endgameSurge ? '#FF4D2E' : theme.hudBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ARENA_X + ARENA_SIZE - 132, 32, 132, 44, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(timerText, ARENA_X + ARENA_SIZE - 66, 55);

    // Multi-team live domination bar
    const barX = ARENA_X;
    const barY = 92;
    const barW = ARENA_SIZE;
    const barH = 34;

    ctx.fillStyle = '#14161B';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 10);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 10);
    ctx.clip();

    const totalShare = state.teams.reduce(
      (acc, t) => acc + Math.max(0, state.stats[t.id]?.sharePct ?? 0),
      0
    );
    const norm = totalShare > 100 ? totalShare : 100;
    let cursorX = barX;
    for (let i = 0; i < state.teams.length; i += 1) {
      const team = state.teams[i]!;
      const share = state.stats[team.id]?.sharePct ?? 0;
      const segW = (share / norm) * barW;
      if (segW > 0.5) {
        ctx.fillStyle = team.color;
        ctx.fillRect(cursorX, barY, segW + 0.5, barH);
        cursorX += segW;
      }
    }
    ctx.restore();

    ctx.strokeStyle = theme.hudBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 10);
    ctx.stroke();

    // Compact team share percentages row (clamped and centered per column)
    const colW = barW / state.teams.length;
    ctx.font = '700 20px "JetBrains Mono", monospace';
    for (let i = 0; i < state.teams.length; i += 1) {
      const team = state.teams[i]!;
      const stat = state.stats[team.id];
      const shortLabel = team.label.length > 10 ? `${team.label.slice(0, 9)}…` : team.label;
      const shareText =
        state.gameMode === 'rps-arena'
          ? `${shortLabel} ${stat?.unitCount ?? 0}`
          : `${shortLabel} ${Math.round(stat?.sharePct ?? 0)}%`;

      const maxTextW = Math.max(60, colW - 34);
      const measuredW = Math.min(maxTextW, ctx.measureText(shareText).width);
      const groupW = 14 + 8 + measuredW;
      const colCenter = barX + colW * i + colW * 0.5;
      const groupStart = colCenter - groupW * 0.5;

      ctx.fillStyle = team.color;
      ctx.beginPath();
      ctx.arc(groupStart + 7, 152, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.textPrimary;
      ctx.textAlign = 'left';
      ctx.fillText(shareText, groupStart + 22, 153, maxTextW);
    }

    ctx.restore();
  }

  private renderTeamDocks(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme
  ): void {
    ctx.save();
    const teams = state.teams;
    const topTeams = teams.slice(0, 2);
    const bottomTeams = teams.slice(2, 4);

    const drawStrip = (list: readonly TeamConfig[], centerY: number): void => {
      if (list.length === 0) {
        return;
      }
      const cardW = list.length === 1 ? 520 : 460;
      const cardH = 128;
      const positions =
        list.length === 1 ? [540] : [280, 800];

      for (let i = 0; i < list.length; i += 1) {
        const team = list[i]!;
        const cx = positions[i]!;
        const x = cx - cardW / 2;
        const y = centerY - cardH / 2;
        const stat = state.stats[team.id];

        ctx.fillStyle = theme.hudCardBg;
        ctx.strokeStyle = stat?.alive === false ? '#2E3342' : theme.hudBorder;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, cardW, cardH, 16);
        ctx.fill();
        ctx.stroke();

        // Avatar or emblem badge
        const badgeCx = x + 64;
        const badgeCy = centerY;
        const avatarImg = this.avatars.get(team.avatarUrl);
        if (avatarImg) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(badgeCx, badgeCy, 34, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(avatarImg, badgeCx - 34, badgeCy - 34, 68, 68);
          ctx.restore();
        } else {
          ctx.fillStyle = team.color;
          ctx.beginPath();
          ctx.arc(badgeCx, badgeCy, 34, 0, Math.PI * 2);
          ctx.fill();
          drawProceduralEmblem(ctx, team.emblem, badgeCx, badgeCy, 28, '#0D0E11');
        }
        ctx.strokeStyle = team.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(badgeCx, badgeCy, 34, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = theme.textPrimary;
        ctx.font = '700 24px "Chakra Petch", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(team.label.slice(0, 14), x + 118, y + 42, cardW - 134);

        const metric =
          state.gameMode === 'rps-arena'
            ? `${stat?.unitCount ?? 0} Birim · %${Math.round(stat?.sharePct ?? 0)}`
            : `%${(stat?.sharePct ?? 0).toFixed(1)} Alan`;
        ctx.fillStyle = theme.textSecondary;
        ctx.font = '700 22px "JetBrains Mono", monospace';
        ctx.fillText(metric, x + 118, y + 84, cardW - 134);
      }
    };

    drawStrip(topTeams, 288);
    if (bottomTeams.length > 0) {
      drawStrip(bottomTeams, 1472);
    } else if (state.gameMode === 'pong-wars' || state.gameMode === 'rps-arena') {
      // Show subtle active status card in bottom strip when <= 2 teams
      ctx.fillStyle = theme.hudCardBg;
      ctx.strokeStyle = theme.hudBorder;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(140, 1424, 800, 92, 16);
      ctx.fill();
      ctx.stroke();

      const statusText =
        state.gameMode === 'pong-wars'
          ? `Hedef Hakimiyet: %${state.effectiveDominationPct}`
          : state.endgameSurge
            ? 'Son 2 Grup: Hız Artışı Aktif!'
            : 'Taş > Makas > Kağıt > Taş';

      ctx.fillStyle = state.endgameSurge ? '#FF4D2E' : theme.textPrimary;
      ctx.font = '700 26px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusText, 540, 1470);
    }

    ctx.restore();
  }

  private renderVictoryBanner(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: TerritoryTheme
  ): void {
    const summary = state.summary;
    if (!summary) {
      return;
    }

    ctx.save();
    ctx.fillStyle = 'rgba(13, 14, 17, 0.72)';
    ctx.fillRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE);

    const cardW = 720;
    const cardH = 380;
    const cardX = (STAGE_WIDTH - cardW) / 2;
    const cardY = ARENA_Y + (ARENA_SIZE - cardH) / 2;

    ctx.fillStyle = '#14161B';
    ctx.strokeStyle = summary.winnerColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.accentGold;
    ctx.font = '700 22px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZAFER', STAGE_WIDTH / 2, cardY + 56);

    ctx.fillStyle = summary.winnerColor;
    ctx.font = '700 54px "Chakra Petch", sans-serif';
    ctx.fillText(summary.winnerLabel.toUpperCase(), STAGE_WIDTH / 2, cardY + 122, cardW - 64);

    const reasonText =
      summary.reason === 'last_core'
        ? 'Son Merkez Ayakta'
        : summary.reason === 'last_faction'
          ? 'Tek Grup Kaldı'
          : summary.reason === 'domination'
            ? `Alan Hakimiyeti (%${summary.winnerSharePct.toFixed(1)})`
            : `Süre Sonu Lideri (%${summary.winnerSharePct.toFixed(1)})`;

    ctx.fillStyle = theme.textSecondary;
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(reasonText, STAGE_WIDTH / 2, cardY + 186, cardW - 64);

    // Compact standings strip
    const rowY = cardY + 266;
    const count = summary.standings.length;
    const colW = (cardW - 80) / Math.max(1, count);
    for (let i = 0; i < count; i += 1) {
      const st = summary.standings[i]!;
      const cx = cardX + 40 + colW * i + colW * 0.5;
      ctx.fillStyle = st.color;
      ctx.font = '700 22px "Chakra Petch", sans-serif';
      ctx.fillText(`${i + 1}. ${st.label}`, cx, rowY, colW - 16);

      ctx.fillStyle = theme.textPrimary;
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText(
        state.gameMode === 'rps-arena' ? `${st.unitCount} br` : `%${st.sharePct.toFixed(1)}`,
        cx,
        rowY + 38,
        colW - 16
      );
    }

    ctx.restore();
  }
}
