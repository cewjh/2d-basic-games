import type { TimedEvent } from '@games/core';
import type { SimEvent, SimState } from '../sim';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface Shockwave {
  x: number;
  y: number;
  startRadius: number;
  endRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 220;
const MAX_SHOCKWAVES = 24;

export class FxSystem {
  private readonly particles: Particle[] = [];
  private readonly shockwaves: Shockwave[] = [];
  private reducedMotion = false;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private seedCursor = 1;

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
    }
  }

  reset(): void {
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.seedCursor = 1;
  }

  private nextPseudoRand(): number {
    this.seedCursor = (this.seedCursor * 1664525 + 1013904223) >>> 0;
    return this.seedCursor / 4294967296;
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speedMin: number,
    speedMax: number,
    radius: number,
    life: number
  ): void {
    if (this.reducedMotion) {
      return;
    }
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      const ang = this.nextPseudoRand() * Math.PI * 2;
      const spd = speedMin + this.nextPseudoRand() * (speedMax - speedMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: radius * (0.7 + this.nextPseudoRand() * 0.6),
        color,
        life,
        maxLife: life
      });
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    startRadius: number,
    endRadius: number,
    color: string,
    life = 0.34
  ): void {
    if (this.shockwaves.length >= MAX_SHOCKWAVES) {
      this.shockwaves.shift();
    }
    this.shockwaves.push({
      x,
      y,
      startRadius,
      endRadius,
      color,
      life,
      maxLife: life
    });
  }

  consumeEvents(events: readonly TimedEvent<SimEvent>[], _state: SimState): void {
    let captureSparksThisBatch = 0;

    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i]!.payload;
      switch (ev.type) {
        case 'tile_capture':
          if (captureSparksThisBatch < 6) {
            this.spawnBurst(ev.x, ev.y, ev.color, 2, 40, 140, 3.2, 0.26);
            captureSparksThisBatch += 1;
          }
          break;
        case 'bomb_blast':
          this.spawnShockwave(ev.x, ev.y, 18, ev.radius, ev.color, 0.38);
          this.spawnBurst(ev.x, ev.y, ev.color, 18, 90, 320, 5.2, 0.42);
          if (!this.reducedMotion) {
            this.shakeTimer = Math.max(this.shakeTimer, 0.16);
            this.shakeIntensity = Math.max(this.shakeIntensity, 7);
          }
          break;
        case 'powerup_pickup':
          this.spawnShockwave(ev.x, ev.y, 14, 58, ev.color, 0.28);
          this.spawnBurst(ev.x, ev.y, '#F3F4F6', 8, 70, 210, 4, 0.3);
          break;
        case 'turret_salvo':
          this.spawnBurst(ev.x, ev.y, ev.color, 2, 60, 150, 3.5, 0.18);
          break;
        case 'core_hit':
          this.spawnShockwave(ev.x, ev.y, 24, 68, ev.color, 0.24);
          this.spawnBurst(ev.x, ev.y, ev.color, 7, 80, 220, 4.4, 0.32);
          if (!this.reducedMotion) {
            this.shakeTimer = Math.max(this.shakeTimer, 0.12);
            this.shakeIntensity = Math.max(this.shakeIntensity, 5);
          }
          break;
        case 'core_destroyed':
          this.spawnShockwave(ev.x, ev.y, 24, 150, ev.color, 0.5);
          this.spawnBurst(ev.x, ev.y, ev.color, 28, 100, 380, 6.2, 0.56);
          if (!this.reducedMotion) {
            this.shakeTimer = Math.max(this.shakeTimer, 0.28);
            this.shakeIntensity = Math.max(this.shakeIntensity, 11);
          }
          break;
        case 'unit_convert':
          this.spawnShockwave(ev.x, ev.y, 10, 34, ev.color, 0.24);
          break;
        case 'unit_eliminated':
          this.spawnBurst(ev.x, ev.y, ev.color, 6, 60, 180, 3.4, 0.26);
          break;
        default:
          break;
      }
    }
  }

  update(dt: number, _state: SimState): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - safeDt);
      if (this.shakeTimer === 0) {
        this.shakeIntensity = 0;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!;
      p.life -= safeDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const s = this.shockwaves[i]!;
      s.life -= safeDt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
      }
    }
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.reducedMotion || this.shakeTimer <= 0 || this.shakeIntensity <= 0) {
      return { x: 0, y: 0 };
    }
    const progress = this.shakeTimer / 0.28;
    const mag = this.shakeIntensity * Math.min(1, progress);
    return {
      x: Math.sin(this.shakeTimer * 180) * mag,
      y: Math.cos(this.shakeTimer * 210) * mag
    };
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    for (let i = 0; i < this.shockwaves.length; i += 1) {
      const s = this.shockwaves[i]!;
      const t = 1 - s.life / s.maxLife;
      const r = s.startRadius + (s.endRadius - s.startRadius) * t;
      ctx.globalAlpha = Math.max(0, 1 - t) * 0.78;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1.5, 5 * (1 - t));
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]!;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
