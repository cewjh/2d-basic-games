import {
  MAX_OUTER_RADIUS,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  TAU,
  type BallEntity,
  type RacerConfig,
  type RingEntity,
  type SimState
} from '../sim';
import { AvatarCache } from './assets';
import type { FxSystem } from './particles';
import { sampleRingColor, THEME_PALETTES, type ThemePalette } from './themes';

const MODE_BADGE_LABEL = {
  escape: 'KAÇIŞ',
  race: 'YARIŞ',
  elimination: 'ELEME'
} as const;

const FINISH_REASON_LABEL = {
  escaped: 'Halkalardan Kaçtı',
  last_survivor: 'Son Hayatta Kalan',
  timeout: 'Süre Doldu'
} as const;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class RingEscapeRenderer {
  private readonly avatars = new AvatarCache();

  preloadAvatars(racers: readonly RacerConfig[]): void {
    for (const r of racers) {
      if (r.avatarUrl) {
        this.avatars.preload(r.avatarUrl);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, state: SimState, fx: FxSystem): void {
    const theme = THEME_PALETTES[state.themeId];

    ctx.save();
    ctx.fillStyle = '#0D0E11';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Subtle radial arena aura
    const aura = ctx.createRadialGradient(
      state.centerX,
      state.centerY,
      40,
      state.centerX,
      state.centerY,
      MAX_OUTER_RADIUS + 180
    );
    aura.addColorStop(0, theme.arenaAura);
    aura.addColorStop(1, 'rgba(13, 14, 17, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    const shake = fx.getShakeOffset();
    ctx.save();
    ctx.translate(shake.x, shake.y);

    this.drawCenterCounter(ctx, state, theme);
    this.drawArenaGuide(ctx, state);

    fx.renderUnderlay(ctx, state);

    for (const ring of state.rings) {
      if (!ring.broken) {
        this.drawRing(ctx, state, ring, theme);
      }
    }

    for (const ball of state.balls) {
      if (ball.active) {
        this.drawBall(ctx, state, ball);
      }
    }

    fx.renderOverlay(ctx);
    ctx.restore();

    this.drawTopHud(ctx, state, theme);

    if (state.phase === 'finished' && state.summary) {
      this.drawVictoryBanner(ctx, state);
    }

    ctx.restore();
  }

  private drawCenterCounter(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: ThemePalette
  ): void {
    const value =
      state.mode === 'elimination'
        ? Object.values(state.stats).filter((s) => !s.eliminated).length
        : state.ringsRemaining;

    ctx.save();
    ctx.fillStyle = theme.counterTint;
    ctx.font = '700 220px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(value), state.centerX, state.centerY + 8);
    ctx.restore();
  }

  private drawArenaGuide(ctx: CanvasRenderingContext2D, state: SimState): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(243, 244, 246, 0.05)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 14]);
    ctx.beginPath();
    ctx.arc(state.centerX, state.centerY, MAX_OUTER_RADIUS + 8, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private drawRing(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    ring: RingEntity,
    theme: ThemePalette
  ): void {
    const baseColor = sampleRingColor(theme, ring.index, state.ringsTotal);
    const half = ring.gapWidthRad * 0.5;

    const segments: Array<[number, number]> = [];
    if (ring.oppositeGap) {
      const a1Start = ring.gapAngle + half;
      const a1End = ring.gapAngle + Math.PI - half;
      const a2Start = ring.gapAngle + Math.PI + half;
      const a2End = ring.gapAngle + TAU - half;
      if (a1End > a1Start + 0.02) {
        segments.push([a1Start, a1End]);
      }
      if (a2End > a2Start + 0.02) {
        segments.push([a2Start, a2End]);
      }
    } else {
      const start = ring.gapAngle + half;
      const end = ring.gapAngle + TAU - half;
      if (end > start + 0.02) {
        segments.push([start, end]);
      }
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = ring.thickness;
    ctx.strokeStyle = baseColor;
    ctx.shadowColor = baseColor;
    ctx.shadowBlur = 10 + ring.hitFlash * 14;

    for (const [start, end] of segments) {
      ctx.beginPath();
      ctx.arc(state.centerX, state.centerY, ring.radius, start, end);
      ctx.stroke();
    }

    if (ring.hitFlash > 0.04) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(ring.hitFlash * 0.55).toFixed(3)})`;
      ctx.lineWidth = Math.max(3, ring.thickness * 0.55);
      for (const [start, end] of segments) {
        ctx.beginPath();
        ctx.arc(state.centerX, state.centerY, ring.radius, start, end);
        ctx.stroke();
      }
    }

    // Subtle crisp lip dots at gap endpoints
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#F3F4F6';
    ctx.globalAlpha = 0.7;
    const capAngles = [ring.gapAngle - half, ring.gapAngle + half];
    if (ring.oppositeGap) {
      capAngles.push(ring.gapAngle + Math.PI - half, ring.gapAngle + Math.PI + half);
    }
    const dotR = Math.max(2, ring.thickness * 0.22);
    for (const a of capAngles) {
      ctx.beginPath();
      ctx.arc(
        state.centerX + ring.radius * Math.cos(a),
        state.centerY + ring.radius * Math.sin(a),
        dotR,
        0,
        TAU
      );
      ctx.fill();
    }

    ctx.restore();
  }

  private drawBall(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    ball: BallEntity
  ): void {
    const { x, y, radius, color, accentColor, avatarUrl, hpDisplay } = ball;
    const counterValue = state.mode === 'elimination' ? ball.bounces : ball.ringsCleared;

    ctx.save();

    // Base fill
    const grad = ctx.createRadialGradient(
      x - radius * 0.3,
      y - radius * 0.3,
      radius * 0.15,
      x,
      y,
      radius
    );
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.28, color);
    grad.addColorStop(1, accentColor ?? color);

    ctx.fillStyle = grad;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12 + ball.hitFlash * 10;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();

    // Outer crisp rim
    ctx.shadowBlur = 0;
    ctx.strokeStyle = ball.hitFlash > 0.2 ? '#FFFFFF' : 'rgba(243, 244, 246, 0.72)';
    ctx.lineWidth = ball.hitFlash > 0.2 ? 3 : 2;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();

    // Optional circular-clipped avatar (preserve aspect ratio via cover crop)
    const img = this.avatars.get(avatarUrl);
    if (img) {
      const innerR = Math.max(4, radius - 2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, innerR, 0, TAU);
      ctx.clip();
      const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const boxSize = innerR * 2;
      const drawW = imgAspect > 1 ? boxSize * imgAspect : boxSize;
      const drawH = imgAspect > 1 ? boxSize : boxSize / Math.max(0.1, imgAspect);
      ctx.drawImage(img, x - drawW * 0.5, y - drawH * 0.5, drawW, drawH);
      ctx.restore();
    }

    // Live counter / visual indicator
    if (hpDisplay === 'ring') {
      const progress =
        state.mode === 'elimination'
          ? ((ball.bounces % 6) + (ball.bounces > 0 && ball.bounces % 6 === 0 ? 6 : 0)) / 6
          : Math.min(1, ball.ringsCleared / Math.max(1, state.ringsTotal));
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x, y, radius + 5, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * Math.max(0.08, progress));
      ctx.stroke();
    } else if (hpDisplay === 'badge') {
      const label = String(counterValue);
      ctx.font = '700 12px "JetBrains Mono", monospace';
      const w = Math.max(20, ctx.measureText(label).width + 10);
      const bx = x + radius * 0.4;
      const by = y + radius * 0.38;
      ctx.fillStyle = '#0D0E11';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      drawRoundedRect(ctx, bx, by, w, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F3F4F6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + w * 0.5, by + 9.5);
    } else if (!img && radius >= 14) {
      ctx.fillStyle = '#0D0E11';
      ctx.font = `700 ${Math.max(11, Math.round(radius * 0.72))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(counterValue), x, y + 1);
    }

    ctx.restore();
  }

  private drawTopHud(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    theme: ThemePalette
  ): void {
    ctx.save();

    // Top main status bar (y: 26..92)
    ctx.fillStyle = 'rgba(20, 22, 27, 0.86)';
    ctx.strokeStyle = '#2E3342';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 32, 26, STAGE_WIDTH - 64, 64, 16);
    ctx.fill();
    ctx.stroke();

    // Mode pill
    ctx.fillStyle = 'rgba(255, 77, 46, 0.16)';
    ctx.strokeStyle = '#FF4D2E';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, 48, 39, 128, 38, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F3F4F6';
    ctx.font = '700 20px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(MODE_BADGE_LABEL[state.mode], 112, 59);

    // Center remaining / alive readout
    const centerText =
      state.mode === 'elimination'
        ? `KALAN: ${Object.values(state.stats).filter((s) => !s.eliminated).length}/${Object.keys(state.stats).length}`
        : `HALKA: ${state.ringsRemaining}/${state.ringsTotal}`;
    ctx.fillStyle = theme.glowAccent;
    ctx.font = '700 24px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(centerText, STAGE_WIDTH * 0.5, 59);

    // Elapsed timer
    ctx.fillStyle = '#F3F4F6';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${state.elapsedSec.toFixed(1)}s`, STAGE_WIDTH - 52, 59);

    // Racer scoreboard pills (y: 102..166)
    const statsList = Object.values(state.stats);
    const maxPerRow = Math.min(4, statsList.length);
    if (maxPerRow > 0) {
      const gap = 10;
      const availW = STAGE_WIDTH - 64;
      const chipW = (availW - gap * (maxPerRow - 1)) / maxPerRow;
      const chipH = statsList.length > 4 ? 32 : 42;

      statsList.forEach((stat, idx) => {
        const row = Math.floor(idx / 4);
        const col = idx % 4;
        const rowCount = row === 0 ? Math.min(4, statsList.length) : statsList.length - 4;
        const rowWidth = rowCount * chipW + (rowCount - 1) * gap;
        const startX = (STAGE_WIDTH - rowWidth) * 0.5;
        const x = startX + col * (chipW + gap);
        const y = 102 + row * (chipH + 6);

        ctx.fillStyle = stat.eliminated ? 'rgba(20, 22, 27, 0.52)' : 'rgba(27, 30, 38, 0.9)';
        ctx.strokeStyle = stat.eliminated ? '#2E3342' : stat.color;
        ctx.lineWidth = stat.eliminated ? 1.5 : 2;
        drawRoundedRect(ctx, x, y, chipW, chipH, 10);
        ctx.fill();
        ctx.stroke();

        // Color dot
        ctx.fillStyle = stat.eliminated ? '#7A8294' : stat.color;
        ctx.beginPath();
        ctx.arc(x + 18, y + chipH * 0.5, 7, 0, TAU);
        ctx.fill();

        // Label
        ctx.fillStyle = stat.eliminated ? '#7A8294' : '#F3F4F6';
        ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const maxLabelChars = maxPerRow >= 4 ? 7 : 11;
        const shortLabel =
          stat.label.length > maxLabelChars
            ? `${stat.label.slice(0, maxLabelChars - 1)}…`
            : stat.label;
        ctx.fillText(shortLabel, x + 32, y + chipH * 0.5);

        // Right metric
        ctx.fillStyle = stat.eliminated ? '#7A8294' : '#F3F4F6';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        const metric =
          state.mode === 'elimination'
            ? stat.eliminated
              ? 'EL'
              : `${stat.bounces}`
            : `${stat.ringsCleared}`;
        ctx.fillText(metric, x + chipW - 12, y + chipH * 0.5);
      });
    }

    ctx.restore();
  }

  private drawVictoryBanner(ctx: CanvasRenderingContext2D, state: SimState): void {
    const summary = state.summary;
    if (!summary) {
      return;
    }

    const cardW = 680;
    const rows = summary.rankings.slice(0, 4);
    const cardH = 210 + rows.length * 46;
    const x = (STAGE_WIDTH - cardW) * 0.5;
    const y = (STAGE_HEIGHT - cardH) * 0.5 - 20;

    ctx.save();
    ctx.fillStyle = 'rgba(13, 14, 17, 0.72)';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    ctx.fillStyle = '#14161B';
    ctx.strokeStyle = '#FF4D2E';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, x, y, cardW, cardH, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#A4ACB9';
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${FINISH_REASON_LABEL[summary.finishReason]} • ${summary.durationSec.toFixed(1)}s`,
      STAGE_WIDTH * 0.5,
      y + 48
    );

    ctx.fillStyle = '#F3F4F6';
    ctx.font = '700 44px "Chakra Petch", sans-serif';
    ctx.fillText(summary.winnerLabel, STAGE_WIDTH * 0.5, y + 104);

    rows.forEach((rank, idx) => {
      const ry = y + 158 + idx * 46;
      ctx.fillStyle = idx === 0 ? 'rgba(255, 77, 46, 0.14)' : '#1B1E26';
      ctx.strokeStyle = idx === 0 ? '#FF4D2E' : '#2E3342';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, x + 36, ry, cardW - 72, 38, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = rank.color;
      ctx.beginPath();
      ctx.arc(x + 62, ry + 19, 8, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#F3F4F6';
      ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${idx + 1}. ${rank.label}`, x + 82, ry + 20);

      ctx.fillStyle = '#A4ACB9';
      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      const detail =
        state.mode === 'elimination'
          ? `${rank.survivedSec.toFixed(1)}s • ${rank.bounces} sekme`
          : `${rank.ringsCleared} halka • ${rank.bounces} sekme`;
      ctx.fillText(detail, x + cardW - 52, ry + 20);
    });

    ctx.restore();
  }
}
