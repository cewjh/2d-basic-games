import type { TimedEvent } from '@games/core';
import { isAngleInGap, TAU, type SimEvent, type SimState } from '../sim';
import { sampleRingColor, THEME_PALETTES } from './themes';

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ArcShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  length: number;
  thickness: number;
  color: string;
  life: number;
  maxLife: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface TrailPoint {
  x: number;
  y: number;
  color: string;
}

export class FxSystem {
  private sparks: SparkParticle[] = [];
  private shards: ArcShard[] = [];
  private waves: Shockwave[] = [];
  private trails = new Map<number, TrailPoint[]>();
  private shakeIntensity = 0;
  private shakePhase = 0;
  private reducedMotion = false;

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  reset(): void {
    this.sparks = [];
    this.shards = [];
    this.waves = [];
    this.trails.clear();
    this.shakeIntensity = 0;
  }

  consumeEvents(events: readonly TimedEvent<SimEvent>[], state: SimState): void {
    const theme = THEME_PALETTES[state.themeId];

    for (const entry of events) {
      const ev = entry.payload;
      switch (ev.type) {
        case 'ring_bounce':
        case 'lip_bounce': {
          const count = this.reducedMotion ? 3 : ev.type === 'lip_bounce' ? 7 : 5;
          this.spawnSparks(ev.x, ev.y, ev.color, count, 140 + ev.intensity * 130);
          break;
        }
        case 'ball_collide': {
          const count = this.reducedMotion ? 2 : 5;
          this.spawnSparks(ev.x, ev.y, '#F3F4F6', count, 120 + ev.intensity * 100);
          break;
        }
        case 'ring_break': {
          const ringColor = sampleRingColor(theme, ev.ringIndex, state.ringsTotal);
          this.waves.push({
            x: state.centerX,
            y: state.centerY,
            radius: ev.ringRadius,
            maxRadius: ev.ringRadius + 95,
            color: ringColor,
            life: 0.42,
            maxLife: 0.42
          });
          if (!this.reducedMotion) {
            this.spawnRingShards(
              state.centerX,
              state.centerY,
              ev.ringRadius,
              ev.gapAngle,
              ev.gapWidthRad,
              ev.oppositeGap,
              ringColor
            );
            this.shakeIntensity = Math.min(10, this.shakeIntensity + 4.5);
          }
          break;
        }
        case 'ball_split':
        case 'swarm_boost':
        case 'ball_eliminated': {
          this.waves.push({
            x: ev.x,
            y: ev.y,
            radius: 14,
            maxRadius: ev.type === 'ball_eliminated' ? 88 : 72,
            color: ev.color,
            life: 0.36,
            maxLife: 0.36
          });
          this.spawnSparks(ev.x, ev.y, ev.color, this.reducedMotion ? 3 : 8, 220);
          break;
        }
        default:
          break;
      }
    }
  }

  private spawnSparks(x: number, y: number, color: string, count: number, speed: number): void {
    if (this.sparks.length > 260) {
      return;
    }
    for (let i = 0; i < count; i += 1) {
      const a = (i / Math.max(1, count)) * TAU + (this.sparks.length % 7) * 0.4;
      const spd = speed * (0.45 + ((i * 37) % 10) * 0.06);
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.5 + (i % 3),
        color,
        life: 0.34,
        maxLife: 0.34
      });
    }
  }

  private spawnRingShards(
    cx: number,
    cy: number,
    radius: number,
    gapAngle: number,
    gapWidthRad: number,
    oppositeGap: boolean,
    color: string
  ): void {
    const sampleCount = 26;
    const dummyRing = { gapAngle, gapWidthRad, oppositeGap };
    for (let i = 0; i < sampleCount; i += 1) {
      const angle = (i / sampleCount) * TAU;
      if (isAngleInGap(angle, dummyRing)) {
        continue;
      }
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      const outSpeed = 160 + ((i * 29) % 11) * 18;
      this.shards.push({
        x,
        y,
        vx: Math.cos(angle) * outSpeed,
        vy: Math.sin(angle) * outSpeed,
        angle: angle + Math.PI * 0.5,
        vAngle: ((i % 2 === 0 ? 1 : -1) * (2.5 + (i % 4))) * 1.1,
        length: 16 + (i % 4) * 5,
        thickness: 5 + (i % 2) * 2,
        color,
        life: 0.58,
        maxLife: 0.58
      });
    }
  }

  update(dt: number, state: SimState): void {
    if (dt <= 0) {
      return;
    }

    const activeIds = new Set<number>();
    const maxTrail = this.reducedMotion ? 4 : 13;
    for (const ball of state.balls) {
      if (!ball.active) {
        continue;
      }
      activeIds.add(ball.id);
      let list = this.trails.get(ball.id);
      if (!list) {
        list = [];
        this.trails.set(ball.id, list);
      }
      list.push({ x: ball.x, y: ball.y, color: ball.color });
      if (list.length > maxTrail) {
        list.shift();
      }
    }

    for (const id of this.trails.keys()) {
      if (!activeIds.has(id)) {
        this.trails.delete(id);
      }
    }

    this.sparks = this.sparks.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      return p.life > 0;
    });

    this.shards = this.shards.filter((s) => {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      s.angle += s.vAngle * dt;
      return s.life > 0;
    });

    this.waves = this.waves.filter((w) => {
      w.life -= dt;
      const t = 1 - Math.max(0, w.life / w.maxLife);
      w.radius = w.radius + (w.maxRadius - w.radius) * Math.min(1, t * 0.35 + dt * 4);
      return w.life > 0;
    });

    this.shakePhase += dt * 48;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 24);
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.reducedMotion || this.shakeIntensity <= 0.1) {
      return { x: 0, y: 0 };
    }
    return {
      x: Math.cos(this.shakePhase) * this.shakeIntensity,
      y: Math.sin(this.shakePhase * 1.3) * this.shakeIntensity
    };
  }

  renderUnderlay(ctx: CanvasRenderingContext2D, state: SimState): void {
    // Ball trails
    for (const ball of state.balls) {
      if (!ball.active) {
        continue;
      }
      const pts = this.trails.get(ball.id);
      if (!pts || pts.length < 2) {
        continue;
      }
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < pts.length; i += 1) {
        const prev = pts[i - 1]!;
        const curr = pts[i]!;
        const ratio = i / pts.length;
        ctx.strokeStyle = ball.color;
        ctx.globalAlpha = ratio * 0.28;
        ctx.lineWidth = Math.max(2, ball.radius * 0.95 * ratio);
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Shockwaves
    for (const w of this.waves) {
      const alpha = Math.max(0, w.life / w.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  renderOverlay(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shards) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.thickness;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s.length * 0.5, 0);
      ctx.lineTo(s.length * 0.5, 0);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.sparks) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha + 0.8, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
}
