import { midiToFreq, ProceduralAudio } from '@games/audio';
import type { TimedEvent } from '@games/core';
import type { SimEvent } from '../sim';

const PENTATONIC_MIDI = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84] as const;

const COOLDOWN_MS = {
  tile_capture: 32,
  wheel_tick: 24,
  unit_convert: 35,
  core_hit: 50,
  pickup: 90,
  salvo: 45
} as const;

export class TerritoryBattleSoundMap {
  private readonly audio = new ProceduralAudio();
  private lastPlayedMs: Record<string, number> = {};
  private noteIndex = 0;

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
    this.noteIndex = 0;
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

      if (ev.type === 'match_end') {
        this.audio.playWin();
        continue;
      }

      if (emittedThisBatch >= 4) {
        continue;
      }

      switch (ev.type) {
        case 'tile_capture':
          if (this.canPlay('tile_capture', timeMs, COOLDOWN_MS.tile_capture)) {
            const midi = PENTATONIC_MIDI[this.noteIndex % PENTATONIC_MIDI.length]!;
            this.noteIndex = (this.noteIndex + 1) % PENTATONIC_MIDI.length;
            this.audio.playNote(midiToFreq(midi), 'marimba', 0.14, 0.42);
            emittedThisBatch += 1;
          }
          break;
        case 'wheel_tick':
          if (this.canPlay('wheel_tick', timeMs, COOLDOWN_MS.wheel_tick)) {
            this.audio.playWheelTick();
            emittedThisBatch += 1;
          }
          break;
        case 'wheel_spin':
          if (this.canPlay('pickup', timeMs, COOLDOWN_MS.pickup)) {
            this.audio.playPickup();
            emittedThisBatch += 1;
          }
          break;
        case 'turret_salvo':
          if (this.canPlay('salvo', timeMs, COOLDOWN_MS.salvo)) {
            const pitch = Math.min(1.6, 0.9 + ev.maxPower * 0.04);
            this.audio.playBlockHit(pitch, 0.52);
            emittedThisBatch += 1;
          }
          break;
        case 'bomb_blast':
          this.audio.playExplosion(0.95);
          emittedThisBatch += 1;
          break;
        case 'powerup_pickup':
          if (this.canPlay('pickup', timeMs, COOLDOWN_MS.pickup)) {
            this.audio.playPickup();
            emittedThisBatch += 1;
          }
          break;
        case 'core_hit':
          if (this.canPlay('core_hit', timeMs, COOLDOWN_MS.core_hit)) {
            this.audio.playHit(0.75);
            emittedThisBatch += 1;
          }
          break;
        case 'core_destroyed':
          this.audio.playExplosion(1.15);
          emittedThisBatch += 1;
          break;
        case 'unit_convert':
          if (this.canPlay('unit_convert', timeMs, COOLDOWN_MS.unit_convert)) {
            this.audio.playBlockHit(1.25, 0.45);
            emittedThisBatch += 1;
          }
          break;
        case 'unit_eliminated':
          if (this.canPlay('unit_convert', timeMs, COOLDOWN_MS.unit_convert)) {
            this.audio.playHit(0.5);
            emittedThisBatch += 1;
          }
          break;
        case 'endgame_surge':
          this.audio.playParry(0.9);
          emittedThisBatch += 1;
          break;
        default:
          break;
      }
    }
  }
}
