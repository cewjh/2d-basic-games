import { midiToFreq, ProceduralAudio } from '@games/audio';
import type { TimedEvent } from '@games/core';
import type { PowerupKind, SimEvent, SimState } from '../sim';

const PENTATONIC_MIDI = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84] as const;

const COOLDOWN_MS = {
  tile_capture: 34,
  wheel_tick: 24,
  unit_convert: 36,
  core_hit: 55,
  pickup: 90,
  salvo: 45,
  lead_change: 800
} as const;

export class TerritoryBattleSoundMap {
  private readonly audio = new ProceduralAudio();
  private lastPlayedMs: Record<string, number> = {};
  private lastCaptureTimeMs = -1000;
  private comboStep = 0;
  private blastDuckUntilMs = -1000;
  private lastCountdownSec = -1;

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
    this.lastCaptureTimeMs = -1000;
    this.comboStep = 0;
    this.blastDuckUntilMs = -1000;
    this.lastCountdownSec = -1;
  }

  private canPlay(key: string, timeMs: number, minGapMs: number): boolean {
    const prev = this.lastPlayedMs[key];
    if (prev !== undefined && timeMs - prev < minGapMs) {
      return false;
    }
    this.lastPlayedMs[key] = timeMs;
    return true;
  }

  private playPowerupSignature(kind: PowerupKind): void {
    switch (kind) {
      case 'bomb':
        this.audio.playHit(0.65);
        this.audio.playNote(midiToFreq(72), 'bell', 0.14, 0.45);
        break;
      case 'split':
        this.audio.playNote(midiToFreq(67), 'bell', 0.11, 0.45);
        this.audio.playNote(midiToFreq(74), 'bell', 0.14, 0.45);
        break;
      case 'pierce':
        this.audio.playLaser(0.65);
        break;
      case 'giant':
        this.audio.playNote(midiToFreq(48), 'synth', 0.22, 0.52);
        this.audio.playNote(midiToFreq(55), 'marimba', 0.18, 0.45);
        break;
    }
  }

  playLeadChange(): void {
    if (this.audio.isMuted()) {
      return;
    }
    const nowMs = Date.now();
    if (!this.canPlay('lead_change', nowMs, COOLDOWN_MS.lead_change)) {
      return;
    }
    this.audio.playNote(midiToFreq(72), 'bell', 0.14, 0.5);
    this.audio.playNote(midiToFreq(79), 'bell', 0.22, 0.52);
  }

  updateCountdown(state: SimState): void {
    if (this.audio.isMuted() || state.phase !== 'running') {
      return;
    }
    const remSec = Math.ceil(Math.max(0, state.maxDurationSec - state.elapsedSec));
    if (remSec >= 1 && remSec <= 5 && remSec !== this.lastCountdownSec) {
      this.lastCountdownSec = remSec;
      const pitchMidi = remSec === 1 ? 84 : 72 + (5 - remSec) * 2;
      this.audio.playNote(midiToFreq(pitchMidi), 'bell', 0.09, 0.36);
    }
  }

  processEvents(events: readonly TimedEvent<SimEvent>[], endgameSurge = false): void {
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
          if (timeMs < this.blastDuckUntilMs) {
            break;
          }
          if (this.canPlay('tile_capture', timeMs, COOLDOWN_MS.tile_capture)) {
            if (timeMs - this.lastCaptureTimeMs < 450) {
              this.comboStep = Math.min(20, this.comboStep + 1);
            } else {
              this.comboStep = 0;
            }
            this.lastCaptureTimeMs = timeMs;

            const baseMidi = PENTATONIC_MIDI[this.comboStep % PENTATONIC_MIDI.length]!;
            const midi = endgameSurge ? Math.min(96, baseMidi + 12) : baseMidi;
            const timbre = this.comboStep >= 6 ? 'bell' : 'marimba';
            this.audio.playNote(midiToFreq(midi), timbre, 0.13, 0.38);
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
            this.audio.playBlockHit(pitch, 0.5);
            emittedThisBatch += 1;
          }
          break;
        case 'bomb_blast':
          this.blastDuckUntilMs = timeMs + 180;
          this.audio.playExplosion(0.95);
          emittedThisBatch += 1;
          break;
        case 'powerup_pickup':
          if (this.canPlay('pickup', timeMs, COOLDOWN_MS.pickup)) {
            this.playPowerupSignature(ev.kind);
            emittedThisBatch += 1;
          }
          break;
        case 'core_hit':
          if (this.canPlay('core_hit', timeMs, COOLDOWN_MS.core_hit)) {
            this.audio.playHit(0.78);
            emittedThisBatch += 1;
          }
          break;
        case 'core_destroyed':
          this.blastDuckUntilMs = timeMs + 220;
          this.audio.playExplosion(1.15);
          emittedThisBatch += 1;
          break;
        case 'unit_convert':
          if (this.canPlay('unit_convert', timeMs, COOLDOWN_MS.unit_convert)) {
            this.audio.playBlockHit(1.25, 0.44);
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
          this.audio.playParry(0.95);
          emittedThisBatch += 1;
          break;
        default:
          break;
      }
    }
  }
}
