import type { EmblemId, PowerupKind } from '../sim';

export class AvatarCache {
  private readonly images = new Map<string, HTMLImageElement>();
  private readonly failed = new Set<string>();

  preload(url: string | undefined): void {
    if (!url || this.images.has(url) || this.failed.has(url)) {
      return;
    }
    if (typeof Image === 'undefined') {
      return;
    }
    const img = new Image();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      this.images.set(url, img);
    };
    img.onerror = () => {
      this.failed.add(url);
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      this.images.set(url, img);
    }
  }

  get(url: string | undefined): HTMLImageElement | null {
    if (!url || this.failed.has(url)) {
      return null;
    }
    const existing = this.images.get(url);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    this.preload(url);
    return null;
  }

  clear(): void {
    this.images.clear();
    this.failed.clear();
  }
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a license-safe procedural SVG data URL emblem for optional avatar testing.
 */
export function createProceduralEmblemDataUrl(label: string, color: string): string {
  const clean = label.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const monogram = escapeXml((clean.slice(0, 2) || 'TB').padEnd(1, ' '));
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#FF4D2E';

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">',
    '<defs>',
    '<radialGradient id="bg" cx="35%" cy="30%" r="75%">',
    `<stop offset="0%" stop-color="${safeColor}" stop-opacity="0.95"/>`,
    '<stop offset="100%" stop-color="#14161B"/>',
    '</radialGradient>',
    '</defs>',
    '<rect width="128" height="128" fill="#0D0E11"/>',
    '<circle cx="64" cy="64" r="60" fill="url(#bg)"/>',
    '<circle cx="64" cy="64" r="46" fill="none" stroke="#F3F4F6" stroke-opacity="0.34" stroke-width="3" stroke-dasharray="18 10"/>',
    '<circle cx="64" cy="64" r="36" fill="#0D0E11" fill-opacity="0.58" stroke="#F3F4F6" stroke-opacity="0.45" stroke-width="2.5"/>',
    `<text x="64" y="75" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="34" fill="#F3F4F6" letter-spacing="1">${monogram}</text>`,
    '</svg>'
  ].join('');

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function drawProceduralEmblem(
  ctx: CanvasRenderingContext2D,
  emblem: EmblemId,
  x: number,
  y: number,
  radius: number,
  strokeColor = '#F3F4F6'
): void {
  if (emblem === 'none' || radius <= 2) {
    return;
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.6, radius * 0.15);

  const r = radius * 0.62;

  switch (emblem) {
    case 'crown': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, r * 0.55);
      ctx.lineTo(-r * 0.95, -r * 0.45);
      ctx.lineTo(-r * 0.35, r * 0.05);
      ctx.lineTo(0, -r * 0.72);
      ctx.lineTo(r * 0.35, r * 0.05);
      ctx.lineTo(r * 0.95, -r * 0.45);
      ctx.lineTo(r * 0.85, r * 0.55);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r : r * 0.44;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(r * 0.78, -r * 0.48);
      ctx.lineTo(r * 0.65, r * 0.25);
      ctx.lineTo(0, r * 0.92);
      ctx.lineTo(-r * 0.65, r * 0.25);
      ctx.lineTo(-r * 0.78, -r * 0.48);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case 'bolt': {
      ctx.beginPath();
      ctx.moveTo(r * 0.15, -r * 0.92);
      ctx.lineTo(-r * 0.55, r * 0.08);
      ctx.lineTo(r * 0.05, r * 0.08);
      ctx.lineTo(-r * 0.18, r * 0.92);
      ctx.lineTo(r * 0.58, -r * 0.12);
      ctx.lineTo(-r * 0.05, -r * 0.12);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'rock': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, r * 0.35);
      ctx.lineTo(-r * 0.85, -r * 0.25);
      ctx.lineTo(-r * 0.3, -r * 0.78);
      ctx.lineTo(r * 0.45, -r * 0.7);
      ctx.lineTo(r * 0.85, -r * 0.05);
      ctx.lineTo(r * 0.55, r * 0.68);
      ctx.lineTo(-r * 0.35, r * 0.72);
      ctx.closePath();
      ctx.fill();

      // Faceted rock highlight & crack detail for instant stone readability
      ctx.strokeStyle =
        strokeColor.toUpperCase() === '#0B1020' || strokeColor.toUpperCase() === '#0D0E11'
          ? 'rgba(255, 255, 255, 0.35)'
          : 'rgba(13, 14, 17, 0.45)';
      ctx.lineWidth = Math.max(1.2, radius * 0.1);
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.72);
      ctx.lineTo(-r * 0.02, -r * 0.08);
      ctx.lineTo(r * 0.78, -r * 0.04);
      ctx.moveTo(-r * 0.02, -r * 0.08);
      ctx.lineTo(-r * 0.26, r * 0.64);
      ctx.stroke();
      break;
    }
    case 'paper': {
      const darkInk =
        strokeColor.toUpperCase() === '#0B1020' || strokeColor.toUpperCase() === '#0D0E11';
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.78);
      ctx.lineTo(r * 0.24, -r * 0.78);
      ctx.lineTo(r * 0.64, -r * 0.38);
      ctx.lineTo(r * 0.64, r * 0.78);
      ctx.lineTo(-r * 0.6, r * 0.78);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = darkInk ? 'rgba(255, 255, 255, 0.75)' : 'rgba(13, 14, 17, 0.72)';
      ctx.lineWidth = Math.max(1.2, radius * 0.1);
      ctx.beginPath();
      // Folded top-right corner crease
      ctx.moveTo(r * 0.24, -r * 0.78);
      ctx.lineTo(r * 0.24, -r * 0.38);
      ctx.lineTo(r * 0.64, -r * 0.38);
      // Document lines
      ctx.moveTo(-r * 0.32, -r * 0.16);
      ctx.lineTo(r * 0.34, -r * 0.16);
      ctx.moveTo(-r * 0.32, r * 0.16);
      ctx.lineTo(r * 0.34, r * 0.16);
      ctx.moveTo(-r * 0.32, r * 0.46);
      ctx.lineTo(r * 0.14, r * 0.46);
      ctx.stroke();
      break;
    }
    case 'scissors': {
      ctx.lineWidth = Math.max(2.1, radius * 0.18);
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, -r * 0.72);
      ctx.lineTo(r * 0.62, r * 0.5);
      ctx.moveTo(r * 0.58, -r * 0.72);
      ctx.lineTo(-r * 0.62, r * 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-r * 0.46, r * 0.62, r * 0.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.46, r * 0.62, r * 0.24, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

export type EyeMood = 'lead' | 'normal' | 'angry';

export function drawExpressiveEyes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  vx: number,
  vy: number,
  mood: EyeMood
): void {
  if (radius < 9) {
    return;
  }

  const speed = Math.hypot(vx, vy);
  const lookX = speed > 1 ? (vx / speed) * radius * 0.14 : 0;
  const lookY = speed > 1 ? (vy / speed) * radius * 0.14 : 0;
  const eyeOffsetX = radius * 0.3;
  const eyeY = y - radius * 0.06 + lookY * 0.5;
  const eyeW = radius * 0.21;
  const eyeH = mood === 'angry' ? radius * 0.22 : radius * 0.28;

  ctx.save();

  for (const side of [-1, 1] as const) {
    const ex = x + side * eyeOffsetX + lookX * 0.5;

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0D0E11';
    ctx.beginPath();
    ctx.arc(ex + lookX * 0.45, eyeY + lookY * 0.45, eyeW * 0.52, 0, Math.PI * 2);
    ctx.fill();

    if (mood === 'angry') {
      ctx.strokeStyle = '#0D0E11';
      ctx.lineWidth = Math.max(1.8, radius * 0.11);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - side * eyeW * 1.1, eyeY - eyeH * 1.15);
      ctx.lineTo(ex + side * eyeW * 0.95, eyeY - eyeH * 0.55);
      ctx.stroke();
    } else if (mood === 'lead') {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.35 - eyeW * 0.2, eyeY - eyeH * 0.25, eyeW * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

export function drawCrownIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color = '#FACC15'
): void {
  const r = size * 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#0D0E11';
  ctx.lineWidth = Math.max(1.5, size * 0.1);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, r * 0.55);
  ctx.lineTo(-r * 0.95, -r * 0.45);
  ctx.lineTo(-r * 0.35, r * 0.05);
  ctx.lineTo(0, -r * 0.72);
  ctx.lineTo(r * 0.35, r * 0.05);
  ctx.lineTo(r * 0.95, -r * 0.45);
  ctx.lineTo(r * 0.85, r * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawPowerupGlyph(
  ctx: CanvasRenderingContext2D,
  kind: PowerupKind,
  x: number,
  y: number,
  r: number,
  col: string
): void {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = Math.max(2.4, r * 0.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'bomb') {
    ctx.beginPath();
    ctx.arc(x, y + 2, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.16, y - r * 0.34);
    ctx.lineTo(x + r * 0.46, y - r * 0.64);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x + r * 0.48, y - r * 0.66, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'split') {
    ctx.beginPath();
    ctx.arc(x - r * 0.26, y, r * 0.23, 0, Math.PI * 2);
    ctx.arc(x + r * 0.26, y, r * 0.23, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'pierce') {
    ctx.beginPath();
    ctx.moveTo(x - r * 0.46, y);
    ctx.lineTo(x + r * 0.46, y);
    ctx.moveTo(x + r * 0.08, y - r * 0.34);
    ctx.lineTo(x + r * 0.46, y);
    ctx.lineTo(x + r * 0.08, y + r * 0.34);
    ctx.moveTo(x - r * 0.22, y - r * 0.26);
    ctx.lineTo(x + r * 0.12, y);
    ctx.lineTo(x - r * 0.22, y + r * 0.26);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
