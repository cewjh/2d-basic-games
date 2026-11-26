import type { TimedEvent } from '@games/core';
import type { FighterState, SimEvent, SimState } from '../sim/types';
import { WEAPON_SPECS } from '../sim/weapons';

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
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  fontSize: number;
}

export class FxSystem {
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private callouts: FloatingCallout[] = [];
  private fighterTrails = new Map<string, Array<{ x: number; y: number }>>();
  private swingTrails = new Map<string, number[]>();
  private shakeMag = 0;
  private fxSeed = 1;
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
    this.fighterTrails.clear();
    this.swingTrails.clear();
    this.shakeMag = 0;
  }

  private nextFxRand(): number {
    this.fxSeed = (this.fxSeed * 1664525 + 1013904223) >>> 0;
    return this.fxSeed / 4294967296;
  }

  consumeEvents(events: readonly TimedEvent<SimEvent>[], state: SimState): void {
    for (const item of events) {
      const ev = item.payload;
      switch (ev.type) {
        case 'bounce':
          this.spawnSparks(ev.x, ev.y, 4, '#A4ACB9', 150, 0.24);
          break;
        case 'parry':
          this.spawnSparks(ev.x, ev.y, 14, ev.reflected ? '#F59E0B' : '#FFF7ED', 340, 0.36);
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 72,
            color: ev.reflected ? '#F59E0B' : '#F3F4F6',
            life: 0.28,
            maxLife: 0.28,
            lineWidth: 4
          });
          this.addCallout(
            ev.x,
            ev.y - 24,
            ev.reflected ? 'REFLECT' : 'PARRY',
            ev.reflected ? '#F59E0B' : '#F3F4F6',
            26
          );
          this.addShake(7);
          break;
        case 'hit': {
          const weaponColor = WEAPON_SPECS[ev.weaponId].color;
          this.spawnSparks(ev.x, ev.y, 10, weaponColor, 280, 0.32);
          this.addCallout(
            ev.x,
            ev.y - 22,
            `-${ev.damage}`,
            ev.reflected ? '#F59E0B' : '#FF4D2E',
            ev.damage >= 8 ? 34 : 28
          );
          this.addShake(Math.min(11, 4 + ev.damage * 0.7));
          break;
        }
        case 'poison_tick':
          this.spawnSparks(ev.x, ev.y, 6, '#A855F7', 120, 0.42);
          this.addCallout(ev.x, ev.y - 36, `-${ev.damage} PSN`, '#C084FC', 22);
          break;
        case 'projectile_reflect':
          this.spawnSparks(ev.x, ev.y, 9, '#F59E0B', 260, 0.28);
          this.addCallout(ev.x, ev.y - 20, 'DEFLECT', '#F59E0B', 22);
          break;
        case 'explosion':
          this.spawnSparks(ev.x, ev.y, 18, '#3B82F6', 360, 0.44);
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: ev.radius,
            color: '#60A5FA',
            life: 0.34,
            maxLife: 0.34,
            lineWidth: 5
          });
          this.addShake(11);
          break;
        case 'pickup': {
          const color = WEAPON_SPECS[ev.weaponId].color;
          this.spawnSparks(ev.x, ev.y, 12, color, 220, 0.38);
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 64,
            color,
            life: 0.3,
            maxLife: 0.3,
            lineWidth: 3.5
          });
          this.addCallout(ev.x, ev.y - 28, WEAPON_SPECS[ev.weaponId].name.toUpperCase(), color, 24);
          break;
        }
        case 'ko': {
          const victim = state.fighters.find((f) => f.id === ev.victimId);
          const color = victim?.color ?? '#FF4D2E';
          this.spawnSparks(ev.x, ev.y, 26, color, 420, 0.58);
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 130,
            color,
            life: 0.45,
            maxLife: 0.45,
            lineWidth: 6
          });
          this.addCallout(ev.x, ev.y - 30, 'K.O.', '#FF4D2E', 38);
          this.addShake(15);
          break;
        }
        default:
          break;
      }
    }
  }

  update(dt: number, state: SimState): void {
    if (dt <= 0) {
      return;
    }

    if (this.shakeMag > 0) {
      this.shakeMag *= Math.exp(-16 * dt);
      if (this.shakeMag < 0.25) {
        this.shakeMag = 0;
      }
    }

    // Update trails when fighting
    if (state.phase === 'fighting') {
      for (const fighter of state.fighters) {
        this.updateFighterTrails(fighter);
      }
    } else if (state.phase === 'intro_wheel') {
      this.fighterTrails.clear();
      this.swingTrails.clear();
    }

    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        return false;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      return true;
    });

    this.shockwaves = this.shockwaves.filter((s) => {
      s.life -= dt;
      return s.life > 0;
    });

    this.callouts = this.callouts.filter((c) => {
      c.life -= dt;
      if (c.life <= 0) {
        return false;
      }
      c.y += c.vy * dt;
      return true;
    });
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.reducedMotion || this.shakeMag <= 0.25) {
      return { x: 0, y: 0 };
    }
    return {
      x: (this.nextFxRand() * 2 - 1) * this.shakeMag,
      y: (this.nextFxRand() * 2 - 1) * this.shakeMag
    };
  }

  getSwingTrail(fighterId: string): readonly number[] {
    return this.swingTrails.get(fighterId) ?? [];
  }

  renderUnderFighters(ctx: CanvasRenderingContext2D, state: SimState): void {
    if (!this.reducedMotion) {
      for (const fighter of state.fighters) {
        if (!fighter.alive) {
          continue;
        }
        const trail = this.fighterTrails.get(fighter.id);
        if (!trail || trail.length < 2) {
          continue;
        }
        for (let i = 0; i < trail.length; i += 1) {
          const pt = trail[i]!;
          const frac = (i + 1) / trail.length;
          ctx.save();
          ctx.globalAlpha = frac * 0.22;
          ctx.fillStyle = fighter.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, fighter.radius * (0.35 + frac * 0.55), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    for (const s of this.shockwaves) {
      const progress = 1 - s.life / s.maxLife;
      const r = 14 + (s.maxRadius - 14) * progress;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.lineWidth * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  renderOverFighters(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of this.callouts) {
      const alpha = Math.min(1, (c.life / c.maxLife) * 1.6);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${c.fontSize}px 'Chakra Petch', sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(13, 14, 17, 0.9)';
      ctx.strokeText(c.text, c.x, c.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
    }
    ctx.restore();
  }

  private updateFighterTrails(fighter: FighterState): void {
    if (!fighter.alive) {
      this.fighterTrails.delete(fighter.id);
      this.swingTrails.delete(fighter.id);
      return;
    }

    let pts = this.fighterTrails.get(fighter.id);
    if (!pts) {
      pts = [];
      this.fighterTrails.set(fighter.id, pts);
    }
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(fighter.x - last.x, fighter.y - last.y) > 4) {
      pts.push({ x: fighter.x, y: fighter.y });
      if (pts.length > 9) {
        pts.shift();
      }
    }

    let angles = this.swingTrails.get(fighter.id);
    if (!angles) {
      angles = [];
      this.swingTrails.set(fighter.id, angles);
    }
    angles.push(fighter.weaponAngle);
    if (angles.length > 6) {
      angles.shift();
    }
  }

  private spawnSparks(
    x: number,
    y: number,
    count: number,
    color: string,
    maxSpeed: number,
    life: number
  ): void {
    const actualCount = this.reducedMotion ? Math.min(4, count) : count;
    for (let i = 0; i < actualCount; i += 1) {
      const angle = this.nextFxRand() * Math.PI * 2;
      const speed = (0.35 + this.nextFxRand() * 0.65) * maxSpeed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 3 + this.nextFxRand() * 4.5,
        color,
        life: life * (0.7 + this.nextFxRand() * 0.4),
        maxLife: life
      });
    }
  }

  private addCallout(x: number, y: number, text: string, color: string, fontSize: number): void {
    this.callouts.push({
      x,
      y,
      vy: -72,
      text,
      color,
      life: 0.68,
      maxLife: 0.68,
      fontSize
    });
  }

  private addShake(amount: number): void {
    if (this.reducedMotion) {
      return;
    }
    this.shakeMag = Math.min(16, Math.max(this.shakeMag, amount));
  }
}
