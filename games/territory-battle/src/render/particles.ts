import type { TimedEvent } from '@games/core';
import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type PowerupKind,
  type SimEvent,
  type SimState
} from '../sim';
import { easeOutBack, parseHexRgb } from './presentation';

type ParticleKind = 'spark' | 'confetti';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  kind: ParticleKind;
  rot: number;
  rotSpeed: number;
}

interface Shockwave {
  x: number;
  y: number;
  startRadius: number;
  endRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export const MAX_PARTICLES = 320;
export const MAX_SHOCKWAVES = 32;
export const MAX_POPUPS = 10;

const POWERUP_TEXT: Record<PowerupKind, string> = {
  bomb: 'BOMBA!',
  split: '×2 TOP!',
  pierce: 'DELİCİ!',
  giant: 'DEV TOP!'
};

function swapRemoveAt<T>(arr: T[], idx: number): void {
  const last = arr.length - 1;
  if (idx < last) {
    arr[idx] = arr[last]!;
  }
  arr.pop();
}

export class GlowSpriteCache {
  private readonly cache = new Map<string, HTMLCanvasElement>();

  get(color: string): HTMLCanvasElement | null {
    const existing = this.cache.get(color);
    if (existing) {
      return existing;
    }
    if (typeof document === 'undefined') {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const gCtx = canvas.getContext('2d');
    if (!gCtx) {
      return null;
    }
    const { r, g, b } = parseHexRgb(color);
    const grad = gCtx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.85)`);
    grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.35)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    gCtx.fillStyle = grad;
    gCtx.fillRect(0, 0, 64, 64);
    this.cache.set(color, canvas);
    return canvas;
  }

  clear(): void {
    this.cache.clear();
  }
}

export class FxSystem {
  private readonly particles: Particle[] = [];
  private readonly shockwaves: Shockwave[] = [];
  private readonly popups: FloatingPopup[] = [];
  private readonly glowSprites = new GlowSpriteCache();

  private reducedMotion = false;
  private trauma = 0;
  private noisePhase = 0;
  private seedCursor = 1;

  private stageFlashColor = '#FFFFFF';
  private stageFlashAlpha = 0;
  private stageFlashTimer = 0;
  private stageFlashCooldown = 0;

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.trauma = 0;
      this.stageFlashTimer = 0;
      this.stageFlashAlpha = 0;
    }
  }

  reset(): void {
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.popups.length = 0;
    this.trauma = 0;
    this.noisePhase = 0;
    this.seedCursor = 1;
    this.stageFlashTimer = 0;
    this.stageFlashAlpha = 0;
    this.stageFlashCooldown = 0;
  }

  getActiveParticleCount(): number {
    return this.particles.length;
  }

  getTrauma(): number {
    return this.trauma;
  }

  private nextPseudoRand(): number {
    this.seedCursor = (this.seedCursor * 1664525 + 1013904223) >>> 0;
    return this.seedCursor / 4294967296;
  }

  private addTrauma(amount: number): void {
    if (this.reducedMotion) {
      return;
    }
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private triggerStageFlash(color: string, alpha: number): void {
    if (this.reducedMotion || this.stageFlashCooldown > 0) {
      return;
    }
    this.stageFlashColor = color;
    this.stageFlashAlpha = Math.min(0.22, alpha);
    this.stageFlashTimer = 0.18;
    this.stageFlashCooldown = 0.52;
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speedMin: number,
    speedMax: number,
    radius: number,
    life: number,
    kind: ParticleKind = 'spark'
  ): void {
    if (this.reducedMotion) {
      return;
    }
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length >= MAX_PARTICLES) {
        // Evict oldest particle in O(1) via swap-remove
        swapRemoveAt(this.particles, 0);
      }
      const ang = this.nextPseudoRand() * Math.PI * 2;
      const spd = speedMin + this.nextPseudoRand() * (speedMax - speedMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: radius * (0.72 + this.nextPseudoRand() * 0.58),
        color,
        life,
        maxLife: life,
        kind,
        rot: this.nextPseudoRand() * Math.PI * 2,
        rotSpeed: (this.nextPseudoRand() - 0.5) * 10
      });
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    startRadius: number,
    endRadius: number,
    color: string,
    life = 0.34,
    lineWidth = 5
  ): void {
    if (this.shockwaves.length >= MAX_SHOCKWAVES) {
      swapRemoveAt(this.shockwaves, 0);
    }
    this.shockwaves.push({
      x,
      y,
      startRadius,
      endRadius,
      color,
      life,
      maxLife: life,
      lineWidth
    });
  }

  spawnPopup(x: number, y: number, text: string, color: string): void {
    if (this.popups.length >= MAX_POPUPS) {
      swapRemoveAt(this.popups, 0);
    }
    let py = y;
    for (let i = 0; i < this.popups.length; i += 1) {
      const other = this.popups[i]!;
      if (Math.abs(other.x - x) < 110 && Math.abs(other.y - py) < 32) {
        py = other.y - 34;
      }
    }
    this.popups.push({
      x: Math.max(88, Math.min(STAGE_WIDTH - 88, x)),
      y: Math.max(96, Math.min(STAGE_HEIGHT - 120, py)),
      text,
      color,
      life: 0.78,
      maxLife: 0.78
    });
  }

  spawnVictoryConfetti(winnerColor: string): void {
    if (this.reducedMotion) {
      return;
    }
    const palette = [winnerColor, '#FACC15', '#F3F4F6', '#38BDF8'];
    for (let i = 0; i < 48; i += 1) {
      if (this.particles.length >= MAX_PARTICLES) {
        swapRemoveAt(this.particles, 0);
      }
      const ang = -Math.PI / 2 + (this.nextPseudoRand() - 0.5) * Math.PI * 0.9;
      const spd = 240 + this.nextPseudoRand() * 440;
      this.particles.push({
        x: ARENA_X + ARENA_SIZE * (0.2 + this.nextPseudoRand() * 0.6),
        y: ARENA_Y + ARENA_SIZE * 0.52,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: 6 + this.nextPseudoRand() * 5,
        color: palette[i % palette.length]!,
        life: 1.6 + this.nextPseudoRand() * 0.7,
        maxLife: 2.2,
        kind: 'confetti',
        rot: this.nextPseudoRand() * Math.PI * 2,
        rotSpeed: (this.nextPseudoRand() - 0.5) * 14
      });
    }
  }

  consumeEvents(events: readonly TimedEvent<SimEvent>[], state: SimState): void {
    let captureSparksThisBatch = 0;

    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i]!.payload;
      switch (ev.type) {
        case 'tile_capture':
          if (captureSparksThisBatch < 5) {
            this.spawnBurst(ev.x, ev.y, ev.color, 2, 45, 145, 3.4, 0.24);
            captureSparksThisBatch += 1;
          }
          break;
        case 'bomb_blast':
          this.spawnShockwave(ev.x, ev.y, 18, ev.radius, ev.color, 0.36, 6);
          this.spawnShockwave(ev.x, ev.y, 10, ev.radius * 0.65, '#F3F4F6', 0.24, 3);
          this.spawnBurst(ev.x, ev.y, ev.color, 22, 100, 340, 5.4, 0.42);
          this.spawnPopup(
            ev.x,
            ev.y - 18,
            ev.capturedCount > 0 ? `BOMBA! +${ev.capturedCount}` : 'BOMBA!',
            ev.color
          );
          this.addTrauma(0.42);
          this.triggerStageFlash(ev.color, 0.16);
          break;
        case 'powerup_pickup':
          this.spawnShockwave(ev.x, ev.y, 14, 62, ev.color, 0.26, 4);
          this.spawnBurst(ev.x, ev.y, '#F3F4F6', 10, 75, 220, 4.2, 0.3);
          if (ev.kind !== 'bomb') {
            this.spawnPopup(ev.x, ev.y - 20, POWERUP_TEXT[ev.kind], ev.color);
          }
          this.addTrauma(0.14);
          break;
        case 'wheel_spin': {
          const wheel = state.wheels.find((w) => w.teamSlot === ev.teamSlot);
          if (wheel && (ev.sector === 'x2' || ev.sector === 'bomb' || ev.forced)) {
            const label = ev.forced
              ? 'ZORUNLU ATEŞ!'
              : ev.sector === 'x2'
                ? `×2 (${ev.storedAmmo})`
                : 'BOMBA!';
            this.spawnPopup(wheel.x + 80, wheel.y - 68, label, wheel.color);
          }
          break;
        }
        case 'turret_salvo':
          this.spawnBurst(ev.x, ev.y, ev.color, 3, 70, 170, 3.8, 0.2);
          break;
        case 'core_hit':
          this.spawnShockwave(ev.x, ev.y, 24, 76, ev.color, 0.26, 5);
          this.spawnBurst(ev.x, ev.y, ev.color, 9, 90, 240, 4.6, 0.32);
          this.spawnPopup(ev.x, ev.y - 36, `CAN ${ev.hp}`, ev.color);
          this.addTrauma(0.32);
          break;
        case 'core_destroyed':
          this.spawnShockwave(ev.x, ev.y, 24, 170, ev.color, 0.52, 7);
          this.spawnShockwave(ev.x, ev.y, 12, 110, '#F3F4F6', 0.36, 4);
          this.spawnBurst(ev.x, ev.y, ev.color, 34, 120, 420, 6.4, 0.58);
          this.spawnPopup(ev.x, ev.y - 36, 'YIKILDI!', ev.color);
          this.addTrauma(0.68);
          this.triggerStageFlash(ev.color, 0.22);
          break;
        case 'unit_convert':
          this.spawnShockwave(ev.x, ev.y, 10, 36, ev.color, 0.22, 3.5);
          break;
        case 'unit_eliminated':
          this.spawnBurst(ev.x, ev.y, ev.color, 6, 60, 180, 3.4, 0.26);
          break;
        case 'match_end':
          this.addTrauma(0.55);
          this.triggerStageFlash(state.summary?.winnerColor ?? '#FACC15', 0.2);
          this.spawnVictoryConfetti(state.summary?.winnerColor ?? '#FACC15');
          break;
        default:
          break;
      }
    }
  }

  update(dt: number, _state: SimState): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    if (this.stageFlashCooldown > 0) {
      this.stageFlashCooldown = Math.max(0, this.stageFlashCooldown - safeDt);
    }
    if (this.stageFlashTimer > 0) {
      this.stageFlashTimer = Math.max(0, this.stageFlashTimer - safeDt);
    }

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - safeDt * 2.2);
      this.noisePhase += safeDt * 28;
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!;
      p.life -= safeDt;
      if (p.life <= 0) {
        swapRemoveAt(this.particles, i);
        continue;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      if (p.kind === 'confetti') {
        p.vy += 420 * safeDt;
        p.vx *= 0.97;
        p.rot += p.rotSpeed * safeDt;
      } else {
        p.vx *= 0.91;
        p.vy *= 0.91;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const s = this.shockwaves[i]!;
      s.life -= safeDt;
      if (s.life <= 0) {
        swapRemoveAt(this.shockwaves, i);
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i]!;
      pop.life -= safeDt;
      if (pop.life <= 0) {
        swapRemoveAt(this.popups, i);
        continue;
      }
      pop.y -= 42 * safeDt;
    }
  }

  private sampleSmoothNoise(seedOffset: number): number {
    const t = this.noisePhase + seedOffset;
    return (
      Math.sin(t * 1.13) * 0.55 +
      Math.sin(t * 2.41 + 1.3) * 0.3 +
      Math.cos(t * 3.89 + 0.7) * 0.15
    );
  }

  getShakeOffset(): { x: number; y: number; rollRad: number } {
    if (this.reducedMotion || this.trauma <= 0.001) {
      return { x: 0, y: 0, rollRad: 0 };
    }
    const shake = this.trauma * this.trauma;
    return {
      x: this.sampleSmoothNoise(0) * 14 * shake,
      y: this.sampleSmoothNoise(19.4) * 14 * shake,
      rollRad: this.sampleSmoothNoise(41.7) * 0.031 * shake
    };
  }

  drawGlow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    alpha = 0.5
  ): void {
    const sprite = this.glowSprites.get(color);
    if (!sprite || alpha <= 0) {
      return;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    for (let i = 0; i < this.shockwaves.length; i += 1) {
      const s = this.shockwaves[i]!;
      const t = 1 - s.life / s.maxLife;
      const r = s.startRadius + (s.endRadius - s.startRadius) * t;
      ctx.globalAlpha = Math.max(0, 1 - t) * 0.82;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1.5, s.lineWidth * (1 - t));
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Batch additive sparks in one pass
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]!;
      if (p.kind !== 'spark') {
        continue;
      }
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Render confetti ribbons in normal blending
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]!;
      if (p.kind !== 'confetti') {
        continue;
      }
      const alpha = Math.min(1, Math.max(0, (p.life / p.maxLife) * 1.4));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.radius, -p.radius * 0.45, p.radius * 2, p.radius * 0.9);
      ctx.restore();
    }

    if (this.stageFlashTimer > 0 && !this.reducedMotion) {
      const frac = this.stageFlashTimer / 0.18;
      ctx.globalAlpha = this.stageFlashAlpha * frac;
      ctx.fillStyle = this.stageFlashColor;
      ctx.fillRect(ARENA_X, ARENA_Y, ARENA_SIZE, ARENA_SIZE);
    }

    ctx.restore();
  }

  renderPopups(ctx: CanvasRenderingContext2D): void {
    if (this.popups.length === 0) {
      return;
    }
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '700 28px "Chakra Petch", sans-serif';

    for (let i = 0; i < this.popups.length; i += 1) {
      const pop = this.popups[i]!;
      const elapsed = pop.maxLife - pop.life;
      const enterT = Math.min(1, elapsed / 0.16);
      const exitT = Math.min(1, pop.life / 0.24);
      const scale = this.reducedMotion ? 1 : 0.55 + 0.45 * easeOutBack(enterT);

      ctx.save();
      ctx.translate(pop.x, pop.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = exitT;
      ctx.strokeStyle = '#0B1020';
      ctx.lineWidth = 6;
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }
}
