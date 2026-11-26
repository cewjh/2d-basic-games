import { ProceduralAudio } from '@games/audio';
import type { TimedEvent } from '@games/core';
import type { SimEvent } from '../sim/types';

export class WeaponBallSoundMap {
  private readonly audio = new ProceduralAudio();

  unlock(): boolean {
    return this.audio.unlock();
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  isMuted(): boolean {
    return this.audio.isMuted();
  }

  processEvents(events: readonly TimedEvent<SimEvent>[]): void {
    if (events.length === 0 || this.audio.isMuted()) {
      return;
    }

    let bounceCount = 0;
    let hitCount = 0;

    for (const item of events) {
      const ev = item.payload;
      switch (ev.type) {
        case 'bounce':
          if (bounceCount < 2) {
            this.audio.playBounce(ev.intensity);
            bounceCount += 1;
          }
          break;
        case 'parry':
          this.audio.playParry(ev.reflected ? 1.05 : 0.85);
          break;
        case 'projectile_reflect':
          this.audio.playParry(0.95);
          break;
        case 'hit':
          if (hitCount < 2) {
            this.audio.playHit(Math.min(1.3, 0.65 + ev.damage * 0.06));
            hitCount += 1;
          }
          break;
        case 'poison_tick':
          this.audio.playHit(0.35);
          break;
        case 'explosion':
          this.audio.playExplosion(1.0);
          break;
        case 'ko':
          this.audio.playExplosion(1.2);
          break;
        case 'pickup':
        case 'wheel_lock':
          this.audio.playPickup();
          break;
        case 'wheel_tick':
          this.audio.playWheelTick();
          break;
        case 'match_end':
          this.audio.playWin();
          break;
        default:
          break;
      }
    }
  }
}
