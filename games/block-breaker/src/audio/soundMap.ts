import { ProceduralAudio } from '@games/audio';
import type { TimedEvent } from '@games/core';
import type { SimEvent } from '../sim';

const COOLDOWN_MS = {
  block_hit: 28,
  block_break: 40,
  laser_hit: 75,
  wall_bounce: 35,
  bomb_explode: 60,
  pickup: 120
} as const;

export class BlockBreakerSoundMap {
  private readonly audio = new ProceduralAudio();
  private lastPlayedMs: Record<string, number> = {};

  unlock(): boolean {
    return this.audio.unlock();
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  isMuted(): boolean {
    return this.audio.isMuted();
  }

  reset(): void {
    this.lastPlayedMs = {};
  }

  private canPlay(key: string, timeMs: number, minGapMs: number): boolean {
    const prev = this.lastPlayedMs[key];
    if (prev !== undefined && timeMs - prev < minGapMs) {
      return false;
    }
    this.lastPlayedMs[key] = timeMs;
    return true;
  }

  processEvents(events: readonly TimedEvent<SimEvent>[]): void {
    if (events.length === 0 || this.audio.isMuted()) {
      return;
    }

    let emittedThisBatch = 0;

    for (const item of events) {
      const ev = item.payload;
      const timeMs = item.timeSec * 1000;

      if (ev.type === 'race_finish') {
        this.audio.playWin();
        continue;
      }

      if (emittedThisBatch >= 4) {
        continue;
      }

      switch (ev.type) {
        case 'wall_bounce':
          if (this.canPlay('wall_bounce', timeMs, COOLDOWN_MS.wall_bounce)) {
            this.audio.playBounce(ev.intensity * 0.85);
            emittedThisBatch += 1;
          }
          break;
        case 'block_hit':
          if (this.canPlay('block_hit', timeMs, COOLDOWN_MS.block_hit)) {
            const pitch = Math.min(
              2.4,
              0.88 + ev.layerIndex * 0.14 + Math.min(12, ev.combo) * 0.04
            );
            const intensity = Math.min(
              1.1,
              0.45 + Math.log10(Math.max(1, ev.damage)) * 0.2
            );
            this.audio.playBlockHit(pitch, intensity);
            emittedThisBatch += 1;
          }
          break;
        case 'block_break':
          if (this.canPlay('block_break', timeMs, COOLDOWN_MS.block_break)) {
            const pitch = Math.min(2.6, 1.05 + ev.layerIndex * 0.16);
            this.audio.playBlockHit(pitch, 0.95);
            emittedThisBatch += 1;
          }
          break;
        case 'laser_hit':
          if (this.canPlay('laser_hit', timeMs, COOLDOWN_MS.laser_hit)) {
            this.audio.playLaser(0.55);
            emittedThisBatch += 1;
          }
          break;
        case 'bomb_explode':
          if (this.canPlay('bomb_explode', timeMs, COOLDOWN_MS.bomb_explode)) {
            this.audio.playExplosion(0.9);
            emittedThisBatch += 1;
          }
          break;
        case 'ball_clone':
        case 'swarm_overflow':
          if (this.canPlay('pickup', timeMs, COOLDOWN_MS.pickup)) {
            this.audio.playPickup();
            emittedThisBatch += 1;
          }
          break;
        default:
          break;
      }
    }
  }
}
