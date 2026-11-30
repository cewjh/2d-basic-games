import { ANTI_HOARD_MULTIPLIER_LIMIT, type TeamConfig, type WheelEntity, type WheelSector } from '../sim';
import { drawProceduralEmblem } from './assets';
import type { TerritoryTheme } from './themes';

interface SectorStyle {
  label: string;
  bg: string;
  text: string;
}

function getSectorStyle(sector: WheelSector, teamColor: string, theme: TerritoryTheme): SectorStyle {
  switch (sector) {
    case 'x2':
      return { label: '×2', bg: '#10B981', text: '#0D0E11' };
    case 'add3':
      return { label: '+3', bg: '#38BDF8', text: '#0D0E11' };
    case 'bomb':
      return { label: 'BOMBA', bg: theme.accentGold, text: '#0D0E11' };
    case 'release':
    default:
      return { label: 'ATEŞ', bg: teamColor, text: '#F3F4F6' };
  }
}

export function renderWheel(
  ctx: CanvasRenderingContext2D,
  wheel: WheelEntity,
  team: TeamConfig,
  theme: TerritoryTheme
): void {
  ctx.save();

  const cardW = 460;
  const cardH = 166;
  const cardX = wheel.x - cardW / 2;
  const cardY = wheel.y - cardH / 2;

  ctx.fillStyle = theme.hudCardBg;
  ctx.strokeStyle = wheel.flashTimer > 0 ? team.color : theme.hudBorder;
  ctx.lineWidth = wheel.flashTimer > 0 ? 3 : 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 16);
  ctx.fill();
  ctx.stroke();

  if (!wheel.alive) {
    ctx.globalAlpha = 0.45;
  }

  const wheelCx = cardX + 86;
  const wheelCy = wheel.y + 4;
  const r = Math.min(62, wheel.radius * 0.84);
  const sectorCount = wheel.sectors.length;
  const sliceRad = (Math.PI * 2) / sectorCount;
  const rotRad = (wheel.angleDeg * Math.PI) / 180;

  // Draw 6 sectors with top pointer aligned at -90 deg
  for (let i = 0; i < sectorCount; i += 1) {
    const startAng = -Math.PI / 2 + rotRad + i * sliceRad;
    const endAng = startAng + sliceRad;
    const style = getSectorStyle(wheel.sectors[i]!, team.color, theme);

    ctx.beginPath();
    ctx.moveTo(wheelCx, wheelCy);
    ctx.arc(wheelCx, wheelCy, r, startAng, endAng);
    ctx.closePath();
    ctx.fillStyle = style.bg;
    ctx.fill();
    ctx.strokeStyle = '#0D0E11';
    ctx.lineWidth = 2;
    ctx.stroke();

    const midAng = startAng + sliceRad / 2;
    ctx.save();
    ctx.translate(
      wheelCx + Math.cos(midAng) * (r * 0.64),
      wheelCy + Math.sin(midAng) * (r * 0.64)
    );
    ctx.rotate(midAng + Math.PI / 2);
    ctx.fillStyle = style.text;
    ctx.font =
      style.label.length > 3
        ? '700 12px "Chakra Petch", sans-serif'
        : '700 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(style.label, 0, 0);
    ctx.restore();
  }

  // Outer bezel + flash ring
  ctx.strokeStyle = wheel.flashTimer > 0 ? '#F3F4F6' : theme.hudBorder;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(wheelCx, wheelCy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Top pointer triangle
  ctx.fillStyle = '#F3F4F6';
  ctx.beginPath();
  ctx.moveTo(wheelCx, wheelCy - r + 7);
  ctx.lineTo(wheelCx - 9, wheelCy - r - 10);
  ctx.lineTo(wheelCx + 9, wheelCy - r - 10);
  ctx.closePath();
  ctx.fill();

  // Center hub
  ctx.fillStyle = '#14161B';
  ctx.beginPath();
  ctx.arc(wheelCx, wheelCy, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  drawProceduralEmblem(ctx, team.emblem, wheelCx, wheelCy, 14, '#F3F4F6');

  // Right-side team ammo & anti-hoard panel
  const infoX = cardX + 168;
  ctx.fillStyle = team.color;
  ctx.beginPath();
  ctx.roundRect(infoX, cardY + 20, 12, 24, 4);
  ctx.fill();

  ctx.fillStyle = theme.textPrimary;
  ctx.font = '700 22px "Chakra Petch", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.label.slice(0, 12), infoX + 20, cardY + 32);

  // Stored Ammo / Firing readout
  const ammoLabel = !wheel.alive
    ? 'ELENDİ'
    : wheel.queuedSalvo > 0
      ? `SALVO: ${wheel.queuedSalvo}`
      : `CEPHANE: ×${wheel.storedAmmo}`;

  ctx.fillStyle = wheel.queuedSalvo > 0 ? team.color : theme.textPrimary;
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(ammoLabel, infoX, cardY + 78);

  // Spin progress bar
  const barW = 264;
  const barH = 8;
  const barY = cardY + 106;
  ctx.fillStyle = '#1B1E26';
  ctx.beginPath();
  ctx.roundRect(infoX, barY, barW, barH, 4);
  ctx.fill();

  const progress = Math.max(0, Math.min(1, wheel.spinTimerSec / wheel.spinPeriodSec));
  ctx.fillStyle = team.color;
  ctx.beginPath();
  ctx.roundRect(infoX, barY, Math.max(4, barW * progress), barH, 4);
  ctx.fill();

  // Anti-hoard multiplier pips
  const pipY = cardY + 134;
  for (let p = 0; p < ANTI_HOARD_MULTIPLIER_LIMIT; p += 1) {
    const filled = p < wheel.consecutiveMultipliers;
    ctx.fillStyle = filled ? theme.accentGold : '#232732';
    ctx.beginPath();
    ctx.roundRect(infoX + p * 22, pipY, 16, 8, 3);
    ctx.fill();
  }

  if (wheel.lastSector) {
    const lastStyle = getSectorStyle(wheel.lastSector, team.color, theme);
    ctx.fillStyle = wheel.forcedRelease ? theme.accentGold : theme.textSecondary;
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      wheel.forcedRelease ? 'ZORUNLU ATEŞ' : `SON: ${lastStyle.label}`,
      cardX + cardW - 18,
      pipY + 4
    );
  }

  ctx.restore();
}
