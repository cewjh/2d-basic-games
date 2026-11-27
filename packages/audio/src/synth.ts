const GAIN_FLOOR = 0.0001;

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
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(endTime + 0.01);
  }
}
