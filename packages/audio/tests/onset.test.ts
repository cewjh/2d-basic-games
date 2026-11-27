import { describe, expect, it } from 'vitest';
import {
  buildWaveformPeaks,
  computeSpectralFlux,
  detectOnsets,
  findNearestZeroCrossing,
  mixDownToMono
} from '../src/onset';

function addBurst(
  buffer: Float32Array,
  sampleRate: number,
  startSec: number,
  freqHz: number,
  amplitude: number,
  decaySec = 0.08
): void {
  const startSample = Math.floor(startSec * sampleRate);
  const length = Math.floor(decaySec * 3 * sampleRate);
  for (let i = 0; i < length; i += 1) {
    const idx = startSample + i;
    if (idx < 0 || idx >= buffer.length) {
      continue;
    }
    const t = i / sampleRate;
    const env = Math.exp(-t / decaySec);
    buffer[idx] = (buffer[idx] ?? 0) + amplitude * env * Math.sin(2 * Math.PI * freqHz * t);
  }
}

describe('pure-TS onset detector and waveform peaks', () => {
  it('mixes multi-channel PCM down to mono and handles empty input', () => {
    expect(mixDownToMono([])).toHaveLength(0);
    expect(mixDownToMono([new Float32Array(0)])).toHaveLength(0);

    const left = new Float32Array([1, -0.5, 0.25]);
    const right = new Float32Array([0, 0.5, 0.75]);
    const mono = mixDownToMono([left, right]);

    expect(Array.from(mono)).toEqual([0.5, 0, 0.5]);
    left[0] = 0;
    expect(mixDownToMono([left])[0]).toBe(0);
  });

  it('detects percussive bursts accurately on synthetic multi-pulse signal', () => {
    const sampleRate = 22050;
    const durationSec = 2.4;
    const mono = new Float32Array(Math.floor(sampleRate * durationSec));
    const expectedTimes = [0.25, 0.75, 1.25, 1.75];

    expectedTimes.forEach((timeSec, idx) => {
      addBurst(mono, sampleRate, timeSec, 220 + idx * 110, 0.9, 0.05);
    });

    const flux = computeSpectralFlux(mono);
    expect(flux.length).toBeGreaterThan(10);
    expect(flux[0]).toBe(0);

    const onsets = detectOnsets(mono, sampleRate, { sensitivity: 0.65 });
    expect(onsets.length).toBeGreaterThanOrEqual(expectedTimes.length);

    for (const target of expectedTimes) {
      const closest = onsets.reduce((best, curr) =>
        Math.abs(curr - target) < Math.abs(best - target) ? curr : best
      );
      expect(Math.abs(closest - target)).toBeLessThan(0.04);
    }
  });

  it('orders onset counts monotonically with sensitivity on mixed loud/soft pulses', () => {
    const sampleRate = 22050;
    const mono = new Float32Array(sampleRate * 3);

    addBurst(mono, sampleRate, 0.3, 180, 1.0, 0.04);
    addBurst(mono, sampleRate, 0.9, 640, 0.18, 0.04);
    addBurst(mono, sampleRate, 1.5, 220, 0.95, 0.04);
    addBurst(mono, sampleRate, 2.1, 720, 0.16, 0.04);
    addBurst(mono, sampleRate, 2.6, 200, 0.9, 0.04);

    const strict = detectOnsets(mono, sampleRate, { sensitivity: 0.1 });
    const sensitive = detectOnsets(mono, sampleRate, { sensitivity: 0.95 });

    expect(sensitive.length).toBeGreaterThanOrEqual(strict.length);
  });

  it('respects trimStartSec and trimEndSec boundaries', () => {
    const sampleRate = 22050;
    const mono = new Float32Array(sampleRate * 3);
    for (const t of [0.2, 0.8, 1.4, 2.0, 2.6]) {
      addBurst(mono, sampleRate, t, 330, 0.85, 0.05);
    }

    const trimmed = detectOnsets(mono, sampleRate, {
      trimStartSec: 0.65,
      trimEndSec: 2.25,
      sensitivity: 0.7
    });

    expect(trimmed.length).toBeGreaterThanOrEqual(3);
    for (const sec of trimmed) {
      expect(sec).toBeGreaterThanOrEqual(0.65);
      expect(sec).toBeLessThanOrEqual(2.25);
    }
  });

  it('snaps target samples to the nearest zero crossing on a sine wave', () => {
    const sampleRate = 22050;
    const freq = 220;
    const mono = new Float32Array(sampleRate);
    for (let i = 0; i < mono.length; i += 1) {
      mono[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate);
    }

    // Target near a peak (~quarter period = 25 samples)
    const target = 1025;
    const snapped = findNearestZeroCrossing(mono, target, 128);
    expect(Math.abs(snapped - target)).toBeLessThanOrEqual(40);
    expect(Math.abs(mono[snapped] ?? 1)).toBeLessThan(0.08);
  });

  it('falls back to a uniform grid on steady ambient drones and returns [] on silence', () => {
    const sampleRate = 22050;
    const silent = new Float32Array(sampleRate * 2);
    expect(detectOnsets(silent, sampleRate)).toEqual([]);

    const drone = new Float32Array(sampleRate * 2);
    for (let i = 0; i < drone.length; i += 1) {
      drone[i] = 0.25 * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
    }

    const onsets = detectOnsets(drone, sampleRate, {
      trimStartSec: 0.2,
      trimEndSec: 1.6,
      fallbackStepSec: 0.28
    });
    expect(onsets.length).toBeGreaterThanOrEqual(4);
    expect(onsets[0]).toBeGreaterThanOrEqual(0.19);
    expect(onsets[onsets.length - 1]).toBeLessThanOrEqual(1.6);
  });

  it('builds normalized [0, 1] waveform peaks of requested bucket count', () => {
    const mono = new Float32Array(2400);
    mono[100] = 0.25;
    mono[1200] = -1.0;
    mono[2000] = 0.5;

    const peaks = buildWaveformPeaks(mono, 120);
    expect(peaks).toHaveLength(120);
    expect(Math.max(...peaks)).toBe(1);
    expect(Math.min(...peaks)).toBeGreaterThanOrEqual(0);

    const silentPeaks = buildWaveformPeaks(new Float32Array(500), 64);
    expect(silentPeaks).toHaveLength(64);
    expect(silentPeaks.every((p) => p === 0)).toBe(true);
  });
});
