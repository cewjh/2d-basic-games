import {
  CustomAudioPlayer,
  midiToFreq,
  ProceduralAudio,
  type CustomAudioTrackConfig,
  type NoteTimbre
} from '@games/audio';
import type { TimedEvent } from '@games/core';
import type { MelodyId, SimEvent } from '../sim';
import { MELODIES } from './melodies';

const COOLDOWN_MS = {
  ring_bounce: 28,
  lip_bounce: 32,
  ball_collide: 40,
  ring_break: 45,
  pickup: 110,
  eliminated: 90
} as const;

const MIN_NOTE_GAP_MS = 55;

export class RingEscapeSoundMap {
  private readonly audio = new ProceduralAudio();
  private readonly customPlayer = new CustomAudioPlayer(this.audio);
  private lastPlayedMs: Record<string, number> = {};
  private lastNoteAtMs = -1000;
  private noteIndex = 0;
  private melodyId: MelodyId = 'ode-to-joy';
  private timbre: NoteTimbre = 'marimba';

  configure(melodyId: MelodyId, timbre: NoteTimbre): void {
    this.melodyId = melodyId;
    this.timbre = timbre;
  }

  getAudioContext(): AudioContext | null {
    return this.audio.getContext();
  }

  setCustomTrack(
    buffer: AudioBuffer,
    onsetsSec: readonly number[],
    config: CustomAudioTrackConfig
  ): void {
    this.customPlayer.loadBuffer(buffer, onsetsSec, config);
  }

  updateCustomTrackConfig(
    config: CustomAudioTrackConfig,
    recomputedOnsetsSec?: readonly number[]
  ): void {
    this.customPlayer.updateConfig(config, recomputedOnsetsSec);
  }

  clearCustomTrack(): void {
    this.customPlayer.clear();
  }

  hasCustomTrack(): boolean {
    return this.customPlayer.hasBuffer();
  }

  previewCustomTrack(count = 3): void {
    this.audio.unlock();
    this.customPlayer.preview(count);
  }

  unlock(): boolean {
    return this.audio.unlock();
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
    if (muted) {
      this.customPlayer.stopAll();
    }
  }

  isMuted(): boolean {
    return this.audio.isMuted();
  }

  reset(): void {
    this.lastPlayedMs = {};
    this.lastNoteAtMs = -1000;
    this.noteIndex = 0;
    this.customPlayer.resetCursor();
    this.customPlayer.stopAll();
  }

  private canPlay(key: string, timeMs: number, minGapMs: number): boolean {
    const prev = this.lastPlayedMs[key];
    if (prev !== undefined && timeMs - prev < minGapMs) {
      return false;
    }
    this.lastPlayedMs[key] = timeMs;
    return true;
  }

  private playBounceAudio(timeMs: number, intensity: number): void {
    if (timeMs - this.lastNoteAtMs < MIN_NOTE_GAP_MS) {
      return;
    }
    if (this.customPlayer.hasBuffer()) {
      const played = this.customPlayer.triggerBounce(intensity);
      if (played) {
        this.lastNoteAtMs = timeMs;
        return;
      }
    }
    this.playNextMelodyNote(timeMs, intensity);
  }

  private playNextMelodyNote(timeMs: number, intensity: number): void {
    if (timeMs - this.lastNoteAtMs < MIN_NOTE_GAP_MS) {
      return;
    }
    const spec = MELODIES[this.melodyId] ?? MELODIES['ode-to-joy'];
    const notes = spec.notes;
    if (notes.length === 0) {
      return;
    }
    const midi = notes[this.noteIndex % notes.length]!;
    this.noteIndex = (this.noteIndex + 1) % notes.length;
    this.lastNoteAtMs = timeMs;
    this.audio.playNote(midiToFreq(midi), this.timbre, 0.24, intensity);
  }

  processEvents(events: readonly TimedEvent<SimEvent>[], totalRings = 10): void {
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
        case 'ring_bounce':
          if (this.canPlay('ring_bounce', timeMs, COOLDOWN_MS.ring_bounce)) {
            this.playBounceAudio(timeMs, Math.min(1.15, 0.52 + ev.intensity * 0.45));
            emittedThisBatch += 1;
          }
          break;
        case 'lip_bounce':
          if (this.canPlay('lip_bounce', timeMs, COOLDOWN_MS.lip_bounce)) {
            this.playBounceAudio(timeMs, Math.min(1.2, 0.6 + ev.intensity * 0.45));
            emittedThisBatch += 1;
          }
          break;
        case 'ball_collide':
          if (this.canPlay('ball_collide', timeMs, COOLDOWN_MS.ball_collide)) {
            this.audio.playBounce(ev.intensity * 0.75);
            emittedThisBatch += 1;
          }
          break;
        case 'ring_break':
          if (this.canPlay('ring_break', timeMs, COOLDOWN_MS.ring_break)) {
            const progress = (ev.ringIndex + 1) / Math.max(1, totalRings);
            this.audio.playRingBreak(progress, 0.9);
            emittedThisBatch += 1;
          }
          break;
        case 'ball_split':
        case 'swarm_boost':
          if (this.canPlay('pickup', timeMs, COOLDOWN_MS.pickup)) {
            this.audio.playPickup();
            emittedThisBatch += 1;
          }
          break;
        case 'ball_eliminated':
          if (this.canPlay('eliminated', timeMs, COOLDOWN_MS.eliminated)) {
            this.audio.playHit(0.8);
            emittedThisBatch += 1;
          }
          break;
        default:
          break;
      }
    }
  }
}
