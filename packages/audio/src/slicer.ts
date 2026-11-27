export type CustomAudioPlaybackMode = 'onset' | 'flow';

export interface CustomAudioTrackConfig {
  mode: CustomAudioPlaybackMode;
  sensitivity: number;
  flowStepMs: number;
  trimStartSec: number;
  trimEndSec: number;
}

export interface CustomAudioHost {
  getContext(): AudioContext | null;
  getMasterOutputNode(): AudioNode | null;
  isMuted(): boolean;
}

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  endTimeSec: number;
}

const GAIN_FLOOR = 0.0001;
const MAX_ACTIVE_VOICES = 2;
const CHOKE_RAMP_SEC = 0.018;
const ONSET_ATTACK_SEC = 0.005;
const ONSET_RELEASE_SEC = 0.035;
const MIN_ONSET_SLICE_SEC = 0.09;
const MAX_ONSET_SLICE_SEC = 0.65;
const FLOW_ATTACK_SEC = 0.008;
const FLOW_RELEASE_SEC = 0.028;
const MIN_FLOW_STEP_SEC = 0.12;
const MAX_FLOW_STEP_SEC = 0.42;
const FALLBACK_STEP_SEC = 0.28;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

function normalizeConfig(
  config: CustomAudioTrackConfig,
  durationSec: number
): CustomAudioTrackConfig {
  const safeDuration = Math.max(0.05, Number.isFinite(durationSec) ? durationSec : 1);
  const trimStartSec = clamp(config.trimStartSec, 0, Math.max(0, safeDuration - 0.05));
  const trimEndSec = clamp(
    config.trimEndSec,
    Math.min(safeDuration, trimStartSec + 0.05),
    safeDuration
  );

  return {
    mode: config.mode === 'flow' ? 'flow' : 'onset',
    sensitivity: clamp(config.sensitivity, 0.05, 1),
    flowStepMs: Math.round(clamp(config.flowStepMs, 120, 420)),
    trimStartSec,
    trimEndSec
  };
}

function filterAndFallbackOnsets(
  rawOnsetsSec: readonly number[],
  trimStartSec: number,
  trimEndSec: number
): number[] {
  const filtered = rawOnsetsSec
    .filter((t) => Number.isFinite(t) && t >= trimStartSec - 0.001 && t <= trimEndSec - 0.04)
    .map((t) => Math.max(trimStartSec, Math.min(trimEndSec - 0.04, t)))
    .sort((a, b) => a - b);

  if (filtered.length >= 1) {
    return filtered;
  }

  const fallback: number[] = [];
  for (let t = trimStartSec; t < trimEndSec - 0.04; t += FALLBACK_STEP_SEC) {
    fallback.push(t);
  }
  if (fallback.length === 0) {
    fallback.push(trimStartSec);
  }
  return fallback;
}

/**
 * Plays bounce-triggered custom audio slices in either rhythmic `onset` mode or continuous `flow` mode,
 * sharing the host's AudioContext and DynamicsCompressorNode with <= 2 active voices.
 */
export class CustomAudioPlayer {
  private readonly host: CustomAudioHost | null;
  private buffer: AudioBuffer | null = null;
  private rawOnsetsSec: number[] = [];
  private activeOnsetsSec: number[] = [];
  private config: CustomAudioTrackConfig = {
    mode: 'onset',
    sensitivity: 0.6,
    flowStepMs: 240,
    trimStartSec: 0,
    trimEndSec: 1
  };
  private onsetIndex = 0;
  private flowCursorSec = 0;
  private muted = false;
  private activeVoices: ActiveVoice[] = [];
  private previewTimers: ReturnType<typeof setTimeout>[] = [];

  constructor(host?: CustomAudioHost) {
    this.host = host ?? null;
  }

  loadBuffer(
    buffer: AudioBuffer,
    onsetsSec: readonly number[],
    config: CustomAudioTrackConfig
  ): void {
    this.stopAll();
    this.buffer = buffer;
    this.rawOnsetsSec = [...onsetsSec];
    this.config = normalizeConfig(config, buffer.duration);
    this.activeOnsetsSec = filterAndFallbackOnsets(
      this.rawOnsetsSec,
      this.config.trimStartSec,
      this.config.trimEndSec
    );
    this.resetCursor();
  }

  updateConfig(config: CustomAudioTrackConfig, recomputedOnsetsSec?: readonly number[]): void {
    if (recomputedOnsetsSec) {
      this.rawOnsetsSec = [...recomputedOnsetsSec];
    }
    const duration = this.buffer ? this.buffer.duration : Math.max(1, config.trimEndSec);
    this.config = normalizeConfig(config, duration);
    if (this.buffer) {
      this.activeOnsetsSec = filterAndFallbackOnsets(
        this.rawOnsetsSec,
        this.config.trimStartSec,
        this.config.trimEndSec
      );
      if (
        this.flowCursorSec < this.config.trimStartSec ||
        this.flowCursorSec >= this.config.trimEndSec
      ) {
        this.flowCursorSec = this.config.trimStartSec;
      }
      if (this.activeOnsetsSec.length > 0) {
        this.onsetIndex = this.onsetIndex % this.activeOnsetsSec.length;
      } else {
        this.onsetIndex = 0;
      }
    }
  }

  clear(): void {
    this.stopAll();
    this.buffer = null;
    this.rawOnsetsSec = [];
    this.activeOnsetsSec = [];
    this.onsetIndex = 0;
    this.flowCursorSec = 0;
  }

  hasBuffer(): boolean {
    return this.buffer !== null;
  }

  getConfig(): CustomAudioTrackConfig {
    return { ...this.config };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopAll();
    }
  }

  isMuted(): boolean {
    return this.muted || Boolean(this.host?.isMuted());
  }

  resetCursor(): void {
    this.onsetIndex = 0;
    this.flowCursorSec = this.config.trimStartSec;
  }

  stopAll(): void {
    for (const timer of this.previewTimers) {
      clearTimeout(timer);
    }
    this.previewTimers = [];

    const ctx = this.host?.getContext() ?? null;
    const now = ctx ? ctx.currentTime : 0;

    for (const voice of this.activeVoices) {
      this.chokeVoice(voice, now, 0.015);
    }
    this.activeVoices = [];
  }

  triggerBounce(intensity = 0.8): boolean {
    if (this.isMuted() || !this.buffer) {
      return false;
    }
    const ctx = this.host?.getContext() ?? null;
    const master = this.host?.getMasterOutputNode() ?? null;
    if (!ctx || !master) {
      return false;
    }

    const now = ctx.currentTime;
    this.pruneEndedVoices(now);
    while (this.activeVoices.length >= MAX_ACTIVE_VOICES) {
      const oldest = this.activeVoices.shift();
      if (oldest) {
        this.chokeVoice(oldest, now, CHOKE_RAMP_SEC);
      }
    }

    const safeIntensity = clamp(intensity, 0.2, 1.35);
    const peakGain = Math.min(0.95, 0.45 + safeIntensity * 0.38);

    let startSec: number;
    let sliceDurSec: number;
    let attackSec: number;
    let releaseSec: number;

    if (this.config.mode === 'flow') {
      const stepSec = clamp(this.config.flowStepMs / 1000, MIN_FLOW_STEP_SEC, MAX_FLOW_STEP_SEC);
      if (this.flowCursorSec + 0.06 >= this.config.trimEndSec) {
        this.flowCursorSec = this.config.trimStartSec;
      }
      startSec = this.flowCursorSec;
      const available = Math.max(0.05, this.config.trimEndSec - startSec);
      sliceDurSec = Math.min(available, stepSec + 0.03);
      attackSec = FLOW_ATTACK_SEC;
      releaseSec = Math.min(FLOW_RELEASE_SEC, sliceDurSec * 0.4);

      this.flowCursorSec += stepSec;
      if (this.flowCursorSec >= this.config.trimEndSec - 0.04) {
        this.flowCursorSec = this.config.trimStartSec;
      }
    } else {
      const onsets = this.activeOnsetsSec;
      const count = onsets.length;
      if (count === 0) {
        return false;
      }
      const idx = this.onsetIndex % count;
      startSec = onsets[idx] ?? this.config.trimStartSec;
      const nextOnset = idx + 1 < count ? onsets[idx + 1] : this.config.trimEndSec;
      const rawSpan = Math.max(0, (nextOnset ?? this.config.trimEndSec) - startSec);
      const maxAvailable = Math.max(0.05, this.config.trimEndSec - startSec);
      sliceDurSec = Math.min(maxAvailable, clamp(rawSpan, MIN_ONSET_SLICE_SEC, MAX_ONSET_SLICE_SEC));
      attackSec = ONSET_ATTACK_SEC;
      releaseSec = Math.min(ONSET_RELEASE_SEC, sliceDurSec * 0.45);
      this.onsetIndex = (idx + 1) % count;
    }

    const source = ctx.createBufferSource();
    source.buffer = this.buffer;
    const gain = ctx.createGain();

    const endTime = now + sliceDurSec;
    const sustainStart = Math.max(now + attackSec, endTime - releaseSec);

    gain.gain.setValueAtTime(GAIN_FLOOR, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + attackSec);
    gain.gain.setValueAtTime(peakGain, sustainStart);
    gain.gain.linearRampToValueAtTime(GAIN_FLOOR, endTime);

    source.connect(gain);
    gain.connect(master);

    source.start(now, startSec, sliceDurSec + 0.01);
    source.stop(endTime + 0.015);

    const voice: ActiveVoice = { source, gain, endTimeSec: endTime + 0.02 };
    source.onended = () => {
      this.activeVoices = this.activeVoices.filter((v) => v !== voice);
    };
    this.activeVoices.push(voice);

    return true;
  }

  preview(count = 3): void {
    if (!this.buffer || this.isMuted()) {
      return;
    }
    this.stopAll();
    this.resetCursor();

    const hits = Math.max(1, Math.min(6, Math.round(count)));
    this.triggerBounce(0.85);
    for (let i = 1; i < hits; i += 1) {
      const timer = setTimeout(() => {
        this.triggerBounce(0.85);
      }, i * 240);
      this.previewTimers.push(timer);
    }
  }

  private pruneEndedVoices(now: number): void {
    this.activeVoices = this.activeVoices.filter((v) => now < v.endTimeSec);
  }

  private chokeVoice(voice: ActiveVoice, now: number, rampSec: number): void {
    try {
      const param = voice.gain.gain;
      if (typeof param.cancelScheduledValues === 'function') {
        param.cancelScheduledValues(now);
      }
      param.setValueAtTime(Math.max(GAIN_FLOOR, param.value || 0.25), now);
      param.linearRampToValueAtTime(GAIN_FLOOR, now + rampSec);
      voice.source.stop(now + rampSec + 0.004);
    } catch {
      // Ignore already-stopped AudioBufferSourceNode errors
    }
  }
}
