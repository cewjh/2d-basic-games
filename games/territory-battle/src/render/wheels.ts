import { ANTI_HOARD_MULTIPLIER_LIMIT, type TeamConfig, type WheelEntity, type WheelSector } from '../sim';
import { drawProceduralEmblem } from './assets';
import { getContrastInk } from './presentation';
import type { TerritoryTheme } from './themes';

interface SectorStyle {
  label: string;
  bg: string;
  text: string;
}

function getSectorStyle(sector: WheelSector, teamColor: string, theme: TerritoryTheme): SectorStyle {
  switch (sector) {
    case 'x2':
      return { label: '×2', bg: '#10B981', text: getContrastInk('#10B981') };
    case 'add3':
      return { label: '+3', bg: '#38BDF8', text: getContrastInk('#38BDF8') };
    case 'bomb':
      return { label: 'BOMBA', bg: theme.accentGold, text: getContrastInk(theme.accentGold) };
    case 'release':
    default:
      return { label: 'ATEŞ', bg: teamColor, text: getContrastInk(teamColor) };
  }
}

export function renderWheel(
  ctx: CanvasRenderingContext2D,
  wheel: WheelEntity,
  team: TeamConfig,
  theme: TerritoryTheme,
  roundedSharePct?: number
): void {
  ctx.save();

  const cardW = 460;
  const cardH = 166;
  const cardX = wheel.x - cardW / 2;
  const cardY = wheel.y - cardH / 2;

  const isHighlighted = wheel.flashTimer > 0 || wheel.queuedSalvo > 0;
  ctx.fillStyle = theme.hudCardBg;
  ctx.strokeStyle = isHighlighted ? team.color : theme.hudBorder;
  ctx.lineWidth = isHighlighted ? 3.5 : 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 16);
  ctx.fill();
  ctx.stroke();

  if (!wheel.alive) {
    ctx.globalAlpha = 0.42;
  }

  const wheelCx = cardX + 82;
  const wheelCy = wheel.y + 4;
  const r = 64;
  const sectorCount = wheel.sectors.length;
  const sliceRad = (Math.PI * 2) / sectorCount;
  const rotRad = (wheel.angleDeg * Math.PI) / 180;

  // Determine active top sector under pointer for flash emphasis
  const normalized = (((-wheel.angleDeg % 360) + 360) % 360);
  const topSectorIdx = Math.floor(normalized / 60) % sectorCount;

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

    if (wheel.flashTimer > 0 && i === topSectorIdx) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
    }

    ctx.strokeStyle = '#0D0E11';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const midAng = startAng + sliceRad / 2;
    ctx.save();
    ctx.translate(
      wheelCx + Math.cos(midAng) * (r * 0.65),
      wheelCy + Math.sin(midAng) * (r * 0.65)
    );
    ctx.rotate(midAng + Math.PI / 2);
    ctx.fillStyle = style.text;
    ctx.font =
      style.label.length > 3
        ? '700 18px "Chakra Petch", sans-serif'
        : '700 22px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(style.label, 0, 0);
    ctx.restore();
  }

  // Outer bezel + flash ring
  ctx.strokeStyle = wheel.flashTimer > 0 ? '#F3F4F6' : theme.hudBorder;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(wheelCx, wheelCy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Top pointer triangle
  ctx.fillStyle = '#F3F4F6';
  ctx.strokeStyle = '#0D0E11';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(wheelCx, wheelCy - r + 8);
  ctx.lineTo(wheelCx - 11, wheelCy - r - 11);
  ctx.lineTo(wheelCx + 11, wheelCy - r - 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center hub
  ctx.fillStyle = '#14161B';
  ctx.beginPath();
  ctx.arc(wheelCx, wheelCy, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.color;
  ctx.lineWidth = 3;
  ctx.stroke();
  drawProceduralEmblem(ctx, team.emblem, wheelCx, wheelCy, 15, '#F3F4F6');

  // Right-side team ammo & anti-hoard panel
  const infoX = cardX + 162;
  ctx.fillStyle = team.color;
  ctx.beginPath();
  ctx.roundRect(infoX, cardY + 18, 12, 26, 4);
  ctx.fill();

  ctx.fillStyle = theme.textPrimary;
  ctx.font = '700 25px "Chakra Petch", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(team.label.slice(0, 12), infoX + 20, cardY + 31, 185);

  if (roundedSharePct !== undefined) {
    ctx.fillStyle = team.color;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`%${roundedSharePct}`, cardX + cardW - 18, cardY + 31);
  }
  ctx.textAlign = 'left';

  // Stored Ammo / Firing readout
  const ammoLabel = !wheel.alive
    ? 'ELENDİ'
    : wheel.queuedSalvo > 0
      ? `ATEŞ: ${wheel.queuedSalvo}`
      : `CEPHANE ×${wheel.storedAmmo}`;

  ctx.fillStyle = wheel.queuedSalvo > 0 ? team.color : theme.textPrimary;
  ctx.font = '700 30px "JetBrains Mono", monospace';
  ctx.fillText(ammoLabel, infoX, cardY + 76, cardW - 178);

  // Spin progress bar
  const barW = 278;
  const barH = 10;
  const barY = cardY + 104;
  ctx.fillStyle = '#1B1E26';
  ctx.beginPath();
  ctx.roundRect(infoX, barY, barW, barH, 5);
  ctx.fill();

  const progress = Math.max(0, Math.min(1, wheel.spinTimerSec / wheel.spinPeriodSec));
  ctx.fillStyle = team.color;
  ctx.beginPath();
  ctx.roundRect(infoX, barY, Math.max(6, barW * progress), barH, 5);
  ctx.fill();

  // Anti-hoard multiplier pips
  const pipY = cardY + 132;
  for (let p = 0; p < ANTI_HOARD_MULTIPLIER_LIMIT; p += 1) {
    const filled = p < wheel.consecutiveMultipliers;
    ctx.fillStyle = filled ? theme.accentGold : '#232732';
    ctx.beginPath();
    ctx.roundRect(infoX + p * 26, pipY, 20, 12, 4);
    ctx.fill();
  }

  if (wheel.lastSector) {
    const lastStyle = getSectorStyle(wheel.lastSector, team.color, theme);
    const pillText = wheel.forcedRelease ? 'ZORUNLU ATEŞ' : `SON: ${lastStyle.label}`;
    const pillW = wheel.forcedRelease ? 150 : 122;
    const pillH = 26;
    const pillX = cardX + cardW - pillW - 16;
    const pillY = pipY - 7;

    ctx.fillStyle = wheel.forcedRelease ? theme.accentGold : '#232732';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 8);
    ctx.fill();

    ctx.fillStyle = wheel.forcedRelease ? '#0B1020' : theme.textPrimary;
    ctx.font = '700 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, pillX + pillW / 2, pillY + pillH / 2 + 0.5, pillW - 10);
  }

  ctx.restore();
}
