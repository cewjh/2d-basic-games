import {
  computeBallEffectiveDamage,
  formatCompactNumber,
  hasAbility,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type BallEntity,
  type BlockEntity,
  type LaneState,
  type RacerConfig,
  type RacerStats,
  type SimState
} from '../sim';
import { AvatarCache } from './assets';
import type { FxSystem } from './particles';

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class BlockBreakerRenderer {
  private readonly avatars = new AvatarCache();

  preloadAvatars(racers: readonly RacerConfig[]): void {
    for (const racer of racers) {
      if (racer.avatarUrl) {
        this.avatars.preload(racer.avatarUrl);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, state: SimState, fx: FxSystem): void {
    ctx.save();
    ctx.fillStyle = '#0D0E11';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    this.renderTopHud(ctx, state);

    const shake = fx.getShakeOffset();
    for (const lane of state.lanes) {
      this.renderLane(ctx, state, lane, fx, shake);
    }

    if (state.phase === 'finished' && state.summary) {
      this.renderVictoryBanner(ctx, state);
    }

    ctx.restore();
  }

  private renderTopHud(ctx: CanvasRenderingContext2D, state: SimState): void {
    // Minimal Arcade Header Strip (y: 18..58)
    ctx.fillStyle = '#F3F4F6';
    ctx.font = "700 26px 'Chakra Petch', sans-serif";
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.scenarioTitle.toUpperCase(), 36, 40);

    // Tabular elapsed timer
    ctx.fillStyle = '#A4ACB9';
    ctx.font = "700 24px 'JetBrains Mono', monospace";
    ctx.textAlign = 'right';
    ctx.fillText(`${state.elapsedSec.toFixed(1)}s`, STAGE_WIDTH - 36, 40);

    // Compact Racer Progress Cards (y: 70..164)
    const entries = Object.values(state.stats);
    const count = Math.max(1, entries.length);
    const totalWidth = STAGE_WIDTH - 72;
    const gap = 12;
    const cardWidth = (totalWidth - gap * (count - 1)) / count;

    entries.forEach((stat, idx) => {
      const cx = 36 + idx * (cardWidth + gap);
      const cy = 70;
      const ch = 94;

      roundRectPath(ctx, cx, cy, cardWidth, ch, 12);
      ctx.fillStyle = '#14161B';
      ctx.fill();
      ctx.strokeStyle = state.winnerId === stat.racerId ? stat.color : '#2E3342';
      ctx.lineWidth = state.winnerId === stat.racerId ? 2.5 : 1.5;
      ctx.stroke();

      // Color / Fusion dot
      this.drawMiniSwatch(ctx, cx + 22, cy + 28, 10, stat.color, stat.secondaryColor);

      // Racer label
      ctx.fillStyle = '#F3F4F6';
      ctx.font = count > 2 ? "700 18px 'Plus Jakarta Sans', sans-serif" : "700 21px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const maxLabelWidth = cardWidth - 110;
      ctx.fillText(this.truncateText(ctx, stat.label, maxLabelWidth), cx + 40, cy + 28);

      // Right compact metric (damage & ball count)
      const badgeText =
        stat.activeBalls > 1
          ? `x${stat.activeBalls} · ${formatCompactNumber(stat.currentDamage)}`
          : `${formatCompactNumber(stat.currentDamage)} GÜÇ`;
      ctx.fillStyle = '#A4ACB9';
      ctx.font = "600 15px 'JetBrains Mono', monospace";
      ctx.textAlign = 'right';
      ctx.fillText(badgeText, cx + cardWidth - 14, cy + 28);

      // Progress Bar
      const barX = cx + 14;
      const barY = cy + 56;
      const barW = cardWidth - 28;
      const barH = 14;
      roundRectPath(ctx, barX, barY, barW, barH, 7);
      ctx.fillStyle = '#1B1E26';
      ctx.fill();

      const fillW = Math.max(0, Math.min(barW, barW * stat.progress));
      if (fillW > 2) {
        roundRectPath(ctx, barX, barY, fillW, barH, 7);
        ctx.fillStyle = stat.color;
        ctx.fill();
      }

      // Percentage text
      ctx.fillStyle = '#7A8294';
      ctx.font = "600 13px 'JetBrains Mono', monospace";
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(stat.progress * 100)}%`, cx + cardWidth - 14, cy + 80);

      ctx.fillStyle = '#7A8294';
      ctx.textAlign = 'left';
      ctx.fillText(`${stat.blocksBroken} blok`, cx + 14, cy + 80);
    });
  }

  private drawMiniSwatch(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    primary: string,
    secondary?: string
  ): void {
    ctx.save();
    if (secondary) {
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI * 0.5, Math.PI * 1.5);
      ctx.closePath();
      ctx.fillStyle = primary;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, r, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = primary;
      ctx.fill();
    }
    ctx.restore();
  }

  private truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (ctx.measureText(text).width <= maxWidth) {
      return text;
    }
    let trimmed = text;
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    return `${trimmed}…`;
  }

  private renderLane(
    ctx: CanvasRenderingContext2D,
    state: SimState,
    lane: LaneState,
    fx: FxSystem,
    shake: { x: number; y: number }
  ): void {
    const { viewportX, viewportY, viewportWidth, viewportHeight } = lane;

    // Lane base panel
    roundRectPath(ctx, viewportX, viewportY, viewportWidth, viewportHeight, 16);
    ctx.fillStyle = '#14161B';
    ctx.fill();

    // Clip to lane viewport
    ctx.save();
    roundRectPath(ctx, viewportX, viewportY, viewportWidth, viewportHeight, 16);
    ctx.clip();

    ctx.translate(viewportX + shake.x, viewportY - lane.cameraY + shake.y);

    // Subtle vertical guide grid inside world
    ctx.strokeStyle = 'rgba(46, 51, 66, 0.24)';
    ctx.lineWidth = 1;
    const gridStep = 140;
    const startGridY = Math.floor(lane.cameraY / gridStep) * gridStep;
    const endGridY = lane.cameraY + viewportHeight + gridStep;
    for (let gy = startGridY; gy <= endGridY; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(lane.worldWidth, gy);
      ctx.stroke();
    }

    // Checkered Finish Line
    this.renderFinishLine(ctx, lane);

    // Visible blocks (culled to camera window)
    const visTop = lane.cameraY - 80;
    const visBottom = lane.cameraY + viewportHeight + 80;
    for (const block of lane.blocks) {
      if (!block.alive || block.y + block.height < visTop || block.y > visBottom) {
        continue;
      }
      this.renderBlock(ctx, block);
    }

    // Ball trails
    fx.renderLaneTrails(ctx, lane.laneIndex);

    // Laser beams
    for (const beam of lane.beams) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.25, beam.ttl / 0.11);
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();

      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Splodey bombs
    for (const bomb of lane.bombs) {
      if (!bomb.alive) {
        continue;
      }
      ctx.save();
      ctx.fillStyle = '#1B1E26';
      ctx.strokeStyle = bomb.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bomb.x, bomb.y, bomb.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(bomb.x + 3, bomb.y - bomb.radius - 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Balls
    for (const ball of lane.balls) {
      this.renderBall(ctx, ball, state.stats[ball.racerId]);
    }

    // Particles, shockwaves, floating numbers
    fx.renderLaneFx(ctx, lane.laneIndex);

    ctx.restore();

    // Lane outer border
    roundRectPath(ctx, viewportX, viewportY, viewportWidth, viewportHeight, 16);
    ctx.strokeStyle = '#2E3342';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Scrollbar indicator when course extends below viewport
    if (lane.worldHeight > viewportHeight + 4) {
      const trackH = viewportHeight - 24;
      const thumbH = Math.max(36, (viewportHeight / lane.worldHeight) * trackH);
      const maxCam = lane.worldHeight - viewportHeight;
      const ratio = maxCam > 0 ? lane.cameraY / maxCam : 0;
      const thumbY = viewportY + 12 + ratio * (trackH - thumbH);
      roundRectPath(ctx, viewportX + viewportWidth - 7, thumbY, 4, thumbH, 2);
      ctx.fillStyle = 'rgba(164, 172, 185, 0.35)';
      ctx.fill();
    }
  }

  private renderFinishLine(ctx: CanvasRenderingContext2D, lane: LaneState): void {
    const sq = 16;
    const cols = Math.ceil(lane.worldWidth / sq);
    const y = lane.finishY;

    ctx.save();
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const isLight = (row + col) % 2 === 0;
        ctx.fillStyle = isLight ? '#F3F4F6' : '#1B1E26';
        ctx.fillRect(col * sq, y + row * sq, sq, sq);
      }
    }
    ctx.fillStyle = '#F3F4F6';
    ctx.font = "700 14px 'Chakra Petch', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('BİTİŞ', lane.worldWidth * 0.5, y - 6);
    ctx.restore();
  }

  private renderBlock(ctx: CanvasRenderingContext2D, block: BlockEntity): void {
    const { x, y, width, height, hp, maxHp, kind, color } = block;
    const hpRatio = maxHp > 0 ? hp / maxHp : 1;

    ctx.save();

    if (kind === 'ramp') {
      const orientation = block.orientation ?? 'left';
      ctx.beginPath();
      if (orientation === 'left') {
        ctx.moveTo(x, y);
        ctx.lineTo(x + width, y + height);
        ctx.lineTo(x, y + height);
      } else {
        ctx.moveTo(x + width, y);
        ctx.lineTo(x + width, y + height);
        ctx.lineTo(x, y + height);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0D0E11';
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelX = orientation === 'left' ? x + width * 0.34 : x + width * 0.66;
      const labelY = y + height * 0.68;
      ctx.fillText(formatCompactNumber(hp), labelX, labelY);
      ctx.restore();
      return;
    }

    roundRectPath(ctx, x, y, width, height, 6);
    ctx.fillStyle = kind === 'armored' ? '#475569' : color;
    ctx.fill();

    // Top inner highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(x + 2, y + 2, Math.max(0, width - 4), 4);

    if (kind === 'armored') {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Corner rivets
      ctx.fillStyle = '#E2E8F0';
      const inset = 5;
      ctx.fillRect(x + inset, y + inset, 3, 3);
      ctx.fillRect(x + width - inset - 3, y + inset, 3, 3);
      ctx.fillRect(x + inset, y + height - inset - 3, 3, 3);
      ctx.fillRect(x + width - inset - 3, y + height - inset - 3, 3, 3);
    } else if (kind === 'bumper') {
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(13, 14, 17, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Procedural crack lines based on remaining HP
    if (hpRatio < 0.75) {
      ctx.strokeStyle = 'rgba(13, 14, 17, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + width * 0.25, y + 2);
      ctx.lineTo(x + width * 0.36, y + height * 0.55);
      if (hpRatio < 0.45) {
        ctx.lineTo(x + width * 0.28, y + height - 2);
        ctx.moveTo(x + width * 0.72, y + height - 2);
        ctx.lineTo(x + width * 0.62, y + height * 0.45);
      }
      if (hpRatio < 0.2) {
        ctx.moveTo(x + 2, y + height * 0.4);
        ctx.lineTo(x + width - 2, y + height * 0.65);
      }
      ctx.stroke();
    }

    // HP readout
    ctx.fillStyle = kind === 'armored' ? '#F8FAFC' : '#0D0E11';
    const fontSize = width < 65 ? 12 : 14;
    ctx.font = `700 ${fontSize}px 'JetBrains Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatCompactNumber(hp), x + width * 0.5, y + height * 0.5 + 1);

    ctx.restore();
  }

  private renderBall(
    ctx: CanvasRenderingContext2D,
    ball: BallEntity,
    _stats: RacerStats | undefined
  ): void {
    const { x, y, radius, color, secondaryColor, avatarUrl, hpDisplay } = ball;
    const dmg = computeBallEffectiveDamage(ball);

    ctx.save();

    // Lazer rotating turret indicator
    if (hasAbility(ball, 'lazer')) {
      const tipX = x + Math.cos(ball.laserAngle) * (radius + 12);
      const tipY = y + Math.sin(ball.laserAngle) * (radius + 12);
      ctx.strokeStyle = '#93C5FD';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    // Sticky ring glow
    if (ball.stickyTimer > 0) {
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Base ball fill (split-circle for Fusion, solid otherwise)
    if (secondaryColor) {
      ctx.beginPath();
      ctx.arc(x, y, radius, Math.PI * 0.5, Math.PI * 1.5);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, radius, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fillStyle = secondaryColor;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Optional circular-clipped avatar (preserve aspect ratio via cover crop)
    const img = this.avatars.get(avatarUrl);
    if (img) {
      const innerR = Math.max(4, radius - 2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, innerR, 0, Math.PI * 2);
      ctx.clip();
      const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const boxSize = innerR * 2;
      const drawW = imgAspect > 1 ? boxSize * imgAspect : boxSize;
      const drawH = imgAspect > 1 ? boxSize : boxSize / Math.max(0.1, imgAspect);
      ctx.drawImage(img, x - drawW * 0.5, y - drawH * 0.5, drawW, drawH);
      ctx.restore();
    }

    // Ball outer stroke
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#F3F4F6';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Ring mode power arc
    if (hpDisplay === 'ring') {
      const arcRatio = Math.min(1, Math.log10(Math.max(1, dmg)) / 4 + 0.25);
      ctx.beginPath();
      ctx.arc(x, y, radius + 4, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * arcRatio);
      ctx.strokeStyle = ball.accentColor ?? '#F59E0B';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Stat readout
    const dmgText = formatCompactNumber(dmg);
    if (hpDisplay === 'badge' || hpDisplay === 'ring' || img) {
      const badgeW = Math.max(30, dmgText.length * 9 + 12);
      const badgeH = 18;
      const bx = x - badgeW * 0.5;
      const by = y - radius - 22;
      roundRectPath(ctx, bx, by, badgeW, badgeH, 9);
      ctx.fillStyle = 'rgba(13, 14, 17, 0.9)';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#F3F4F6';
      ctx.font = "700 12px 'JetBrains Mono', monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dmgText, x, by + badgeH * 0.5 + 0.5);
    } else {
      ctx.fillStyle = '#0D0E11';
      ctx.font = `700 ${radius >= 24 ? 15 : 13}px 'JetBrains Mono', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dmgText, x + 0.5, y + 1);
      ctx.fillStyle = '#F3F4F6';
      ctx.fillText(dmgText, x, y);
    }

    ctx.restore();
  }

  private renderVictoryBanner(ctx: CanvasRenderingContext2D, state: SimState): void {
    const summary = state.summary;
    if (!summary) {
      return;
    }
    const winnerStat = state.stats[summary.winnerId];
    const accent = winnerStat?.color ?? '#FF4D2E';

    const bw = 620;
    const bh = 250;
    const bx = (STAGE_WIDTH - bw) * 0.5;
    const by = 640;

    ctx.save();
    roundRectPath(ctx, bx, by, bw, bh, 20);
    ctx.fillStyle = 'rgba(20, 22, 27, 0.94)';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = "700 20px 'Chakra Petch', sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      summary.finishReason === 'finish_line' ? 'BİTİŞ ÇİZGİSİ' : 'SÜRE SONU',
      STAGE_WIDTH * 0.5,
      by + 42
    );

    ctx.fillStyle = '#F3F4F6';
    ctx.font = "700 44px 'Chakra Petch', sans-serif";
    ctx.fillText(summary.winnerLabel.toUpperCase(), STAGE_WIDTH * 0.5, by + 96);

    ctx.fillStyle = '#A4ACB9';
    ctx.font = "600 18px 'JetBrains Mono', monospace";
    ctx.fillText(
      `${summary.durationSec.toFixed(1)}s · ${winnerStat?.blocksBroken ?? 0} blok · ${formatCompactNumber(winnerStat?.totalDamage ?? 0)} hasar`,
      STAGE_WIDTH * 0.5,
      by + 148
    );

    const rankingLine = summary.rankings
      .slice(0, 4)
      .map((r, i) => `${i + 1}. ${r.label} (${Math.round(r.progress * 100)}%)`)
      .join('  ·  ');
    ctx.fillStyle = '#7A8294';
    ctx.font = "600 15px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(this.truncateText(ctx, rankingLine, bw - 48), STAGE_WIDTH * 0.5, by + 198);

    ctx.restore();
  }
}
