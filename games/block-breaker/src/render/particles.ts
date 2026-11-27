import type { TimedEvent } from '@games/core';
import { formatCompactNumber, type SimEvent, type SimState } from '../sim';

interface Particle {
  laneIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  square: boolean;
}

interface Shockwave {
  laneIndex: number;
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

interface FloatingCallout {
  laneIndex: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  fontSize: number;
}

interface BallTrail {
  laneIndex: number;
  color: string;
  radius: number;
  points: Array<{ x: number; y: number }>;
}

const MAX_PARTICLES = 320;
const MAX_CALLOUTS = 64;

export class FxSystem {
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private callouts: FloatingCallout[] = [];
  private trails = new Map<string, BallTrail>();
  private shakeMag = 0;
  private fxSeed = 1337;
  private reducedMotion = false;

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.shakeMag = 0;
    }
  }

  reset(): void {
    this.particles = [];
    this.shockwaves = [];
    this.callouts = [];
    this.trails.clear();
    this.shakeMag = 0;
  }

  private nextRand(): number {
    this.fxSeed = (this.fxSeed * 1664525 + 1013904223) >>> 0;
    return this.fxSeed / 4294967296;
  }

  private addShake(amount: number): void {
    if (this.reducedMotion) {
      return;
    }
    this.shakeMag = Math.min(12, Math.max(this.shakeMag, amount));
  }

  private spawnParticles(
    laneIndex: number,
    x: number,
    y: number,
    count: number,
    color: string,
    speed: number,
    life: number,
    square = false
  ): void {
    if (this.reducedMotion || this.particles.length >= MAX_PARTICLES) {
      return;
    }
    const allowed = Math.min(count, MAX_PARTICLES - this.particles.length);
    for (let i = 0; i < allowed; i += 1) {
      const angle = this.nextRand() * Math.PI * 2;
      const mag = speed * (0.35 + this.nextRand() * 0.75);
      this.particles.push({
        laneIndex,
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        size: square ? 4 + this.nextRand() * 5 : 2.5 + this.nextRand() * 3.5,
        color,
        life,
        maxLife: life,
        square
      });
    }
  }

  private addCallout(
    laneIndex: number,
    x: number,
    y: number,
    text: string,
    color: string,
    fontSize = 20
  ): void {
    if (this.callouts.length >= MAX_CALLOUTS) {
      this.callouts.shift();
    }
    this.callouts.push({
      laneIndex,
      x,
      y,
      vy: -56,
      text,
      color,
      life: 0.45,
      maxLife: 0.45,
      fontSize
    });
  }

  consumeEvents(events: readonly TimedEvent<SimEvent>[], _state: SimState): void {
    for (const item of events) {
      const ev = item.payload;
      switch (ev.type) {
        case 'wall_bounce':
          this.spawnParticles(ev.laneIndex, ev.x, ev.y, 3, '#A4ACB9', 130, 0.2);
          break;
        case 'block_hit':
          this.spawnParticles(ev.laneIndex, ev.x, ev.y, 5, '#F3F4F6', 210, 0.24);
          this.addCallout(
            ev.laneIndex,
            ev.x,
            ev.y - 10,
            `-${formatCompactNumber(ev.damage)}`,
            '#F3F4F6',
            ev.damage >= 50 ? 23 : 18
          );
          if (ev.damage >= 25) {
            this.addShake(3.5);
          }
          break;
        case 'block_break':
          this.spawnParticles(
            ev.laneIndex,
            ev.x + ev.width * 0.5,
            ev.y + ev.height * 0.5,
            10,
            ev.color,
            260,
            0.34,
            true
          );
          this.addShake(ev.kind === 'armored' ? 6 : 3);
          break;
        case 'ball_clone':
          this.shockwaves.push({
            laneIndex: ev.laneIndex,
            x: ev.x,
            y: ev.y,
            maxRadius: 48,
            color: '#EC4899',
            life: 0.28,
            maxLife: 0.28,
            lineWidth: 3
          });
          break;
        case 'swarm_overflow':
          this.shockwaves.push({
            laneIndex: ev.laneIndex,
            x: ev.x,
            y: ev.y,
            maxRadius: 68,
            color: '#F59E0B',
            life: 0.34,
            maxLife: 0.34,
            lineWidth: 4
          });
          this.addCallout(ev.laneIndex, ev.x, ev.y - 24, 'x1.5 GÜÇ', '#F59E0B', 22);
          break;
        case 'bomb_explode':
          this.spawnParticles(ev.laneIndex, ev.x, ev.y, 16, '#F97316', 320, 0.42);
          this.shockwaves.push({
            laneIndex: ev.laneIndex,
            x: ev.x,
            y: ev.y,
            maxRadius: ev.blastRadius,
            color: '#F97316',
            life: 0.3,
            maxLife: 0.3,
            lineWidth: 4
          });
          this.addCallout(
            ev.laneIndex,
            ev.x,
            ev.y - 16,
            `-${formatCompactNumber(ev.damage)}`,
            '#FDBA74',
            24
          );
          this.addShake(6.5);
          break;
        case 'sticky_tick':
          this.spawnParticles(ev.laneIndex, ev.x, ev.y, 3, '#06B6D4', 120, 0.22);
          break;
        case 'laser_hit':
          this.spawnParticles(ev.laneIndex, ev.x2, ev.y2, 5, ev.color, 180, 0.22);
          break;
        case 'race_finish':
          this.addShake(8);
          break;
        default:
          break;
      }
    }
  }

  update(dt: number, state: SimState): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    for (const p of this.particles) {
      p.life -= safeDt;
      p.vy += 420 * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const sw of this.shockwaves) {
      sw.life -= safeDt;
    }
    this.shockwaves = this.shockwaves.filter((sw) => sw.life > 0);

    for (const c of this.callouts) {
      c.life -= safeDt;
      c.y += c.vy * safeDt;
    }
    this.callouts = this.callouts.filter((c) => c.life > 0);

    if (this.shakeMag > 0) {
      this.shakeMag = Math.max(0, this.shakeMag - 28 * safeDt);
    }

    if (this.reducedMotion) {
      this.trails.clear();
      return;
    }

    const activeIds = new Set<string>();
    for (const lane of state.lanes) {
      for (const ball of lane.balls) {
        activeIds.add(ball.id);
        let trail = this.trails.get(ball.id);
        if (!trail) {
          trail = {
            laneIndex: lane.laneIndex,
            color: ball.color,
            radius: ball.radius,
            points: []
          };
          this.trails.set(ball.id, trail);
        }
        trail.radius = ball.radius;
        trail.points.push({ x: ball.x, y: ball.y });
        if (trail.points.length > 8) {
          trail.points.shift();
        }
      }
    }

    for (const id of this.trails.keys()) {
      if (!activeIds.has(id)) {
        this.trails.delete(id);
      }
    }
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.reducedMotion || this.shakeMag <= 0.2) {
      return { x: 0, y: 0 };
    }
    const angle = this.nextRand() * Math.PI * 2;
    return {
      x: Math.cos(angle) * this.shakeMag,
      y: Math.sin(angle) * this.shakeMag
    };
  }

  renderLaneTrails(ctx: CanvasRenderingContext2D, laneIndex: number): void {
    if (this.reducedMotion) {
      return;
    }
    for (const trail of this.trails.values()) {
      if (trail.laneIndex !== laneIndex || trail.points.length < 2) {
        continue;
      }
      const len = trail.points.length;
      for (let i = 0; i < len - 1; i += 1) {
        const pt = trail.points[i]!;
        const ratio = (i + 1) / len;
        ctx.save();
        ctx.globalAlpha = ratio * 0.22;
        ctx.fillStyle = trail.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, trail.radius * ratio * 0.82, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  renderLaneFx(ctx: CanvasRenderingContext2D, laneIndex: number): void {
    for (const sw of this.shockwaves) {
      if (sw.laneIndex !== laneIndex) {
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      const radius = Math.max(4, sw.maxRadius * progress);
      ctx.save();
      ctx.globalAlpha = Math.max(0, (sw.life / sw.maxLife) * 0.85);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) {
      if (p.laneIndex !== laneIndex) {
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      if (p.square) {
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const c of this.callouts) {
      if (c.laneIndex !== laneIndex) {
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (c.life / c.maxLife) * 1.4));
      ctx.font = `700 ${c.fontSize}px 'JetBrains Mono', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0D0E11';
      ctx.fillText(c.text, c.x + 1.5, c.y + 1.5);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }
}
