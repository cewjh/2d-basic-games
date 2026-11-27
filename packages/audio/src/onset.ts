export interface DetectOnsetsOptions {
  sensitivity?: number;
  minGapSec?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  fallbackStepSec?: number;
  fftSize?: number;
  hopSize?: number;
}

const MIN_FFT_SIZE = 256;
const MAX_FFT_SIZE = 4096;
const DEFAULT_FFT_SIZE = 1024;
const DEFAULT_HOP_SIZE = 512;
const DEFAULT_SENSITIVITY = 0.6;
const DEFAULT_MIN_GAP_SEC = 0.11;
const DEFAULT_FALLBACK_STEP_SEC = 0.28;
const ZERO_CROSSING_RADIUS = 128;
const SILENCE_FLOOR = 1e-5;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

function normalizeFftSize(raw: number | undefined): number {
  const target = raw !== undefined && Number.isFinite(raw) ? Math.round(raw) : DEFAULT_FFT_SIZE;
  const clamped = Math.max(MIN_FFT_SIZE, Math.min(MAX_FFT_SIZE, target));
  let pow2 = MIN_FFT_SIZE;
  while (pow2 * 2 <= clamped) {
    pow2 *= 2;
  }
  return pow2;
}

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT. `re` and `im` lengths must be an equal power of 2.
 */
function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    while ((j & bit) !== 0) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i] ?? 0;
      const ti = im[i] ?? 0;
      re[i] = re[j] ?? 0;
      im[i] = im[j] ?? 0;
      re[j] = tr;
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let start = 0; start < n; start += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < halfLen; k += 1) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + halfLen;
        const oddRe = re[oddIdx] ?? 0;
        const oddIm = im[oddIdx] ?? 0;

        const tRe = wRe * oddRe - wIm * oddIm;
        const tIm = wRe * oddIm + wIm * oddRe;

        const evenRe = re[evenIdx] ?? 0;
        const evenIm = im[evenIdx] ?? 0;

        re[oddIdx] = evenRe - tRe;
        im[oddIdx] = evenIm - tIm;
        re[evenIdx] = evenRe + tRe;
        im[evenIdx] = evenIm + tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Mixes multi-channel PCM buffers down to a single mono Float32Array.
 */
export function mixDownToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) {
    return new Float32Array(0);
  }
  const first = channels[0];
  if (!first || first.length === 0) {
    return new Float32Array(0);
  }
  if (channels.length === 1) {
    return new Float32Array(first);
  }

  const length = first.length;
  const mono = new Float32Array(length);
  const invCount = 1 / channels.length;

  for (let i = 0; i < length; i += 1) {
    let sum = 0;
    for (let ch = 0; ch < channels.length; ch += 1) {
      sum += channels[ch]?.[i] ?? 0;
    }
    mono[i] = sum * invCount;
  }
  return mono;
}

/**
 * Computes half-wave rectified spectral flux per hop frame using Hann window + Radix-2 FFT.
 */
export function computeSpectralFlux(
  mono: Float32Array,
  options?: { fftSize?: number; hopSize?: number }
): Float32Array {
  if (mono.length === 0) {
    return new Float32Array(0);
  }

  const fftSize = normalizeFftSize(options?.fftSize);
  const rawHop =
    options?.hopSize !== undefined && Number.isFinite(options.hopSize)
      ? Math.round(options.hopSize)
      : Math.min(DEFAULT_HOP_SIZE, fftSize >> 1);
  const hopSize = Math.max(64, Math.min(fftSize, rawHop));

  const frameCount =
    mono.length <= fftSize ? 1 : Math.floor((mono.length - fftSize) / hopSize) + 1;
  const halfBins = (fftSize >> 1) + 1;

  const hann = new Float64Array(fftSize);
  for (let n = 0; n < fftSize; n += 1) {
    hann[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (fftSize - 1)));
  }

  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const prevMag = new Float64Array(halfBins);
  const flux = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame += 1) {
    const offset = frame * hopSize;
    re.fill(0);
    im.fill(0);

    const limit = Math.min(fftSize, mono.length - offset);
    for (let n = 0; n < limit; n += 1) {
      re[n] = (mono[offset + n] ?? 0) * (hann[n] ?? 0);
    }

    fftInPlace(re, im);

    let frameFlux = 0;
    for (let k = 0; k < halfBins; k += 1) {
      const rk = re[k] ?? 0;
      const ik = im[k] ?? 0;
      const mag = Math.hypot(rk, ik);
      if (frame > 0) {
        const diff = mag - (prevMag[k] ?? 0);
        if (diff > 0) {
          frameFlux += diff;
        }
      }
      prevMag[k] = mag;
    }

    flux[frame] = frame === 0 ? 0 : frameFlux;
  }

  return flux;
}

/**
 * Snaps a target sample index to the nearest zero crossing within ±searchRadiusSamples
 * (falling back to minimum absolute amplitude) to prevent slice-edge DC clicks.
 */
export function findNearestZeroCrossing(
  mono: Float32Array,
  targetSample: number,
  searchRadiusSamples = ZERO_CROSSING_RADIUS
): number {
  if (mono.length === 0) {
    return 0;
  }

  const center = Math.max(0, Math.min(mono.length - 1, Math.round(targetSample)));
  const radius = Math.max(0, Math.floor(searchRadiusSamples));
  const lo = Math.max(0, center - radius);
  const hi = Math.min(mono.length - 1, center + radius);

  const centerVal = mono[center] ?? 0;
  if (centerVal === 0) {
    return center;
  }

  for (let d = 0; d <= radius; d += 1) {
    const left = center - d;
    if (left >= lo && left + 1 <= hi) {
      const a = mono[left] ?? 0;
      const b = mono[left + 1] ?? 0;
      if (a === 0) {
        return left;
      }
      if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
        return Math.abs(a) <= Math.abs(b) ? left : left + 1;
      }
    }

    if (d > 0) {
      const right = center + d;
      if (right >= lo && right + 1 <= hi) {
        const a = mono[right] ?? 0;
        const b = mono[right + 1] ?? 0;
        if (a === 0) {
          return right;
        }
        if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
          return Math.abs(a) <= Math.abs(b) ? right : right + 1;
        }
      }
    }
  }

  let bestIdx = center;
  let bestAbs = Math.abs(centerVal);
  for (let i = lo; i <= hi; i += 1) {
    const absVal = Math.abs(mono[i] ?? 0);
    if (absVal < bestAbs) {
      bestAbs = absVal;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function buildUniformOnsetGrid(
  mono: Float32Array,
  sampleRate: number,
  trimStartSec: number,
  trimEndSec: number,
  trimStartSample: number,
  trimEndSample: number,
  stepSec: number,
  minGapSec: number
): number[] {
  const onsets: number[] = [];
  const minGapSamples = Math.max(1, Math.round(minGapSec * sampleRate));
  let lastSample = -minGapSamples;

  for (let t = trimStartSec; t < trimEndSec - 0.04; t += stepSec) {
    const rawSample = Math.round(t * sampleRate);
    const snapped = Math.max(
      trimStartSample,
      Math.min(trimEndSample - 1, findNearestZeroCrossing(mono, rawSample, ZERO_CROSSING_RADIUS))
    );
    if (snapped - lastSample >= minGapSamples) {
      onsets.push(snapped / sampleRate);
      lastSample = snapped;
    }
  }

  if (onsets.length === 0 && trimEndSample > trimStartSample) {
    onsets.push(trimStartSample / sampleRate);
  }
  return onsets;
}

/**
 * Detects rhythmic onset timestamps (in seconds) within an optional trim window.
 * Falls back to a uniform grid on non-silent ambient/drone clips when < 2 transients exist.
 */
export function detectOnsets(
  mono: Float32Array,
  sampleRate: number,
  options?: DetectOnsetsOptions
): number[] {
  if (mono.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return [];
  }

  const durationSec = mono.length / sampleRate;
  const sensitivity = clamp(options?.sensitivity ?? DEFAULT_SENSITIVITY, 0, 1);
  const minGapSec = Math.max(0.03, options?.minGapSec ?? DEFAULT_MIN_GAP_SEC);
  const fallbackStepSec = Math.max(0.08, options?.fallbackStepSec ?? DEFAULT_FALLBACK_STEP_SEC);

  const trimStartSec = clamp(options?.trimStartSec ?? 0, 0, durationSec);
  const trimEndSec = clamp(options?.trimEndSec ?? durationSec, trimStartSec, durationSec);

  const trimStartSample = Math.max(0, Math.min(mono.length, Math.floor(trimStartSec * sampleRate)));
  const trimEndSample = Math.max(
    trimStartSample,
    Math.min(mono.length, Math.floor(trimEndSec * sampleRate))
  );

  if (trimEndSample - trimStartSample < 32) {
    return [];
  }

  const windowed = mono.subarray(trimStartSample, trimEndSample);
  let maxAbs = 0;
  for (let i = 0; i < windowed.length; i += 1) {
    const v = Math.abs(windowed[i] ?? 0);
    if (v > maxAbs) {
      maxAbs = v;
    }
  }
  if (maxAbs < SILENCE_FLOOR) {
    return [];
  }

  const fftSize = normalizeFftSize(options?.fftSize);
  const hopSize = Math.max(
    64,
    Math.min(
      fftSize,
      options?.hopSize !== undefined && Number.isFinite(options.hopSize)
        ? Math.round(options.hopSize)
        : Math.min(DEFAULT_HOP_SIZE, fftSize >> 1)
    )
  );

  const flux = computeSpectralFlux(windowed, { fftSize, hopSize });
  let peakFlux = 0;
  for (let i = 0; i < flux.length; i += 1) {
    const v = flux[i] ?? 0;
    if (v > peakFlux) {
      peakFlux = v;
    }
  }

  const onsets: number[] = [];
  if (peakFlux > 0 && flux.length >= 3) {
    const multiplier = 2.4 - sensitivity * 1.4;
    const noiseFloor = Math.max(peakFlux * 0.04, 1e-4);
    const halfWin = 7;
    const minGapSamples = Math.max(1, Math.round(minGapSec * sampleRate));
    let lastSnapped = -minGapSamples;

    for (let i = 1; i < flux.length; i += 1) {
      const val = flux[i] ?? 0;
      const prev = flux[i - 1] ?? 0;
      const next = i + 1 < flux.length ? (flux[i + 1] ?? 0) : 0;

      if (val < prev || val < next) {
        continue;
      }

      const winLo = Math.max(0, i - halfWin);
      const winHi = Math.min(flux.length - 1, i + halfWin);
      let sum = 0;
      for (let w = winLo; w <= winHi; w += 1) {
        sum += flux[w] ?? 0;
      }
      const localMean = sum / (winHi - winLo + 1);
      const threshold = localMean * multiplier + noiseFloor;

      if (val <= threshold) {
        continue;
      }

      const rawSample = trimStartSample + i * hopSize;
      const snapped = Math.max(
        trimStartSample,
        Math.min(trimEndSample - 1, findNearestZeroCrossing(mono, rawSample, ZERO_CROSSING_RADIUS))
      );

      if (snapped - lastSnapped >= minGapSamples) {
        onsets.push(snapped / sampleRate);
        lastSnapped = snapped;
      }
    }
  }

  if (onsets.length < 2) {
    return buildUniformOnsetGrid(
      mono,
      sampleRate,
      trimStartSec,
      trimEndSec,
      trimStartSample,
      trimEndSample,
      fallbackStepSec,
      minGapSec
    );
  }

  return onsets;
}

/**
 * Downsamples mono PCM into normalized [0, 1] peak buckets for HiDPI Canvas waveform rendering.
 */
export function buildWaveformPeaks(mono: Float32Array, bucketCount = 120): number[] {
  const count = Math.max(16, Math.min(512, Math.round(bucketCount)));
  const peaks = new Array<number>(count).fill(0);

  if (mono.length === 0) {
    return peaks;
  }

  let globalMax = 0;
  for (let b = 0; b < count; b += 1) {
    const start = Math.floor((b * mono.length) / count);
    const end = Math.max(start + 1, Math.floor(((b + 1) * mono.length) / count));
    let bucketMax = 0;
    for (let i = start; i < end && i < mono.length; i += 1) {
      const absVal = Math.abs(mono[i] ?? 0);
      if (absVal > bucketMax) {
        bucketMax = absVal;
      }
    }
    peaks[b] = bucketMax;
    if (bucketMax > globalMax) {
      globalMax = bucketMax;
    }
  }

  if (globalMax <= 0) {
    return peaks;
  }

  for (let b = 0; b < count; b += 1) {
    peaks[b] = (peaks[b] ?? 0) / globalMax;
  }
  return peaks;
}
