const GAIN_FLOOR = 0.0001;

export type NoteTimbre = 'marimba' | 'bell' | 'synth';

/**
 * Converts a MIDI note number to frequency in Hz (A4 = 69 -> 440 Hz).
 */
export function midiToFreq(midiNote: number): number {
  const safeMidi = Number.isFinite(midiNote) ? Math.max(12, Math.min(127, midiNote)) : 60;
  return 440 * Math.pow(2, (safeMidi - 69) / 12);
}

type AudioContextConstructor = new () => AudioContext;

function resolveAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function clampIntensity(intensity: number): number {
  if (!Number.isFinite(intensity)) {
    return 0.5;
  }
  return Math.max(0.1, Math.min(1.5, intensity));
}

function clampPitchScale(pitchScale: number): number {
  if (!Number.isFinite(pitchScale)) {
    return 1;
  }
  return Math.max(0.5, Math.min(2.8, pitchScale));
}

/**
 * Procedural Web Audio synthesizer with click-free exponential envelopes and safe headless fallback.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterOutput: AudioNode | null = null;
  private muted = false;

  unlock(): boolean {
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) {
      return false;
    }

    if (!this.ctx) {
      this.ctx = new Ctor();
    }

    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      void this.ctx.resume();
    }

    return true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * Returns the shared AudioContext (initializing/resuming it lazily in browser environments).
   */
  getContext(): AudioContext | null {
    if (!this.ctx && !this.unlock()) {
      return null;
    }
    return this.ctx;
  }

  /**
   * Returns the shared master DynamicsCompressorNode output so custom audio shares clipping protection.
   */
  getMasterOutputNode(): AudioNode | null {
    const ctx = this.getContext();
    if (!ctx) {
      return null;
    }
    return this.getMasterOutput(ctx);
  }

  playBounce(intensity = 0.6): void {
    const amp = 0.14 * clampIntensity(intensity);
    this.playTone('sine', 240, 120, 0.08, amp);
  }

  playParry(intensity = 0.8): void {
    const scale = clampIntensity(intensity);
    this.playTone('triangle', 920, 1480, 0.09, 0.18 * scale);
    this.playTone('sine', 1640, 880, 0.11, 0.11 * scale);
  }

  playHit(intensity = 0.8): void {
    const scale = clampIntensity(intensity);
    this.playTone('sawtooth', 190, 58, 0.12, 0.22 * scale);
  }

  playExplosion(intensity = 1.0): void {
    const scale = clampIntensity(intensity);
    this.playTone('sawtooth', 120, 32, 0.28, 0.26 * scale);
    this.playTone('triangle', 85, 28, 0.32, 0.22 * scale);
  }

  playPickup(): void {
    this.playTone('sine', 520, 880, 0.1, 0.15);
    this.playTone('triangle', 780, 1180, 0.12, 0.12, 0.045);
  }

  playWheelTick(): void {
    this.playTone('square', 680, 420, 0.035, 0.08);
  }

  playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone('triangle', freq, freq * 1.02, 0.18, 0.16, idx * 0.08);
    });
  }

  playBlockHit(pitchScale = 1.0, intensity = 0.7): void {
    const pitch = clampPitchScale(pitchScale);
    const scale = clampIntensity(intensity);
    this.playTone('triangle', 320 * pitch, 210 * pitch, 0.055, 0.14 * scale);
    this.playTone('sine', 640 * pitch, 480 * pitch, 0.04, 0.07 * scale);
  }

  playLaser(intensity = 0.6): void {
    const scale = clampIntensity(intensity);
    this.playTone('sawtooth', 1280, 420, 0.095, 0.11 * scale);
    this.playTone('sine', 1860, 740, 0.075, 0.06 * scale);
  }

  playNote(
    freqHz: number,
    timbre: NoteTimbre = 'marimba',
    durationSec = 0.24,
    intensity = 0.7
  ): void {
    const freq = Number.isFinite(freqHz) ? Math.max(40, Math.min(4400, freqHz)) : 440;
    const dur = Number.isFinite(durationSec) ? Math.max(0.05, Math.min(1.5, durationSec)) : 0.24;
    const scale = clampIntensity(intensity);

    switch (timbre) {
      case 'bell':
        this.playTone('sine', freq, freq * 1.001, dur * 1.3, 0.15 * scale);
        this.playTone('triangle', freq * 2, freq * 2.002, dur * 0.85, 0.07 * scale);
        this.playTone('sine', freq * 3, freq * 2.99, dur * 0.55, 0.035 * scale);
        break;
      case 'synth':
        this.playTone('triangle', freq, freq * 0.998, dur * 0.95, 0.16 * scale);
        this.playTone('sawtooth', freq * 2, freq * 1.98, dur * 0.35, 0.05 * scale);
        break;
      case 'marimba':
      default:
        this.playTone('sine', freq, freq * 0.996, dur, 0.19 * scale);
        this.playTone('sine', freq * 4, freq * 3.98, dur * 0.28, 0.045 * scale);
        break;
    }
  }

  playRingBreak(progress = 0.5, intensity = 0.85): void {
    const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0.5;
    const scale = clampIntensity(intensity);
    const base = 330 + p * 330;
    this.playTone('triangle', base, base * 1.01, 0.16, 0.14 * scale, 0);
    this.playTone('sine', base * 1.5, base * 1.51, 0.16, 0.1 * scale, 0.028);
    this.playTone('sine', base * 2, base * 2.01, 0.2, 0.08 * scale, 0.055);
    this.playTone('sawtooth', base * 0.8, base * 0.35, 0.09, 0.09 * scale, 0);
  }

  private getMasterOutput(ctx: AudioContext): AudioNode {
    if (this.masterOutput) {
      return this.masterOutput;
    }
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      if (comp.threshold) {
        comp.threshold.value = -14;
      }
      if (comp.knee) {
        comp.knee.value = 18;
      }
      if (comp.ratio) {
        comp.ratio.value = 8;
      }
      if (comp.attack) {
        comp.attack.value = 0.003;
      }
      if (comp.release) {
        comp.release.value = 0.14;
      }
      comp.connect(ctx.destination);
      this.masterOutput = comp;
      return comp;
    }
    this.masterOutput = ctx.destination;
    return ctx.destination;
  }

  private ensureReadyContext(): AudioContext | null {
    if (this.muted) {
      return null;
    }
    if (!this.ctx && !this.unlock()) {
      return null;
    }
    return this.ctx;
  }

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    peakGain: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureReadyContext();
    if (!ctx) {
      return;
    }

    const startTime = ctx.currentTime + delaySec;
    const endTime = startTime + Math.max(0.02, durationSec);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), endTime);

    gain.gain.setValueAtTime(GAIN_FLOOR, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(GAIN_FLOOR, peakGain), startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(GAIN_FLOOR, endTime);

    osc.connect(gain);
    gain.connect(this.getMasterOutput(ctx));

    osc.start(startTime);
    osc.stop(endTime + 0.01);
  }
}
