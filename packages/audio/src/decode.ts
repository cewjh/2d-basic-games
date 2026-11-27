import { mixDownToMono } from './onset';

export const MAX_AUDIO_FILE_BYTES = 25 * 1024 * 1024;
export const SUPPORTED_AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.webm';

export type DecodeAudioResult =
  | {
      ok: true;
      buffer: AudioBuffer;
      mono: Float32Array;
      sampleRate: number;
      durationSec: number;
    }
  | {
      ok: false;
      error: string;
    };

export type DecodeAudioFileResult =
  | {
      ok: true;
      rawBytes: ArrayBuffer;
      buffer: AudioBuffer;
      mono: Float32Array;
      sampleRate: number;
      durationSec: number;
    }
  | {
      ok: false;
      error: string;
    };

type AudioContextConstructor = new () => AudioContext;

function resolveTempAudioContextCtor(): AudioContextConstructor | null {
  const scope = globalThis as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/**
 * Decodes an ArrayBuffer into an AudioBuffer + mono PCM without detaching the caller's buffer.
 */
export async function decodeAudioArrayBuffer(
  rawBytes: ArrayBuffer,
  ctx?: AudioContext | null
): Promise<DecodeAudioResult> {
  if (!(rawBytes instanceof ArrayBuffer) || rawBytes.byteLength === 0) {
    return { ok: false, error: 'Ses dosyası boş görünüyor.' };
  }
  if (rawBytes.byteLength > MAX_AUDIO_FILE_BYTES) {
    return { ok: false, error: 'Ses dosyası boyutu en fazla 25 MB olabilir.' };
  }

  let targetCtx = ctx ?? null;
  let ownsContext = false;
  if (!targetCtx) {
    const Ctor = resolveTempAudioContextCtor();
    if (!Ctor) {
      return { ok: false, error: 'Bu ortamda Web Audio API desteklenmiyor.' };
    }
    targetCtx = new Ctor();
    ownsContext = true;
  }

  try {
    // Always pass a defensive copy so decodeAudioData never neuters the persisted ArrayBuffer.
    const bufferCopy = rawBytes.slice(0);
    const buffer = await targetCtx.decodeAudioData(bufferCopy);
    const channels: Float32Array[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      channels.push(buffer.getChannelData(c));
    }
    const mono = mixDownToMono(channels);
    if (mono.length === 0 || !Number.isFinite(buffer.duration) || buffer.duration <= 0) {
      return {
        ok: false,
        error: 'Ses dosyası çözümlenemedi. Bu tarayıcıda MP3, M4A veya WAV formatı önerilir.'
      };
    }

    return {
      ok: true,
      buffer,
      mono,
      sampleRate: buffer.sampleRate,
      durationSec: buffer.duration
    };
  } catch {
    return {
      ok: false,
      error: 'Ses dosyası çözümlenemedi. Bu tarayıcıda MP3, M4A veya WAV formatı önerilir.'
    };
  } finally {
    if (ownsContext && typeof targetCtx.close === 'function') {
      void targetCtx.close().catch(() => {});
    }
  }
}

/**
 * Validates and decodes a browser File into rawBytes + decoded AudioBuffer + mono PCM.
 */
export async function decodeAudioFile(
  file: File,
  ctx?: AudioContext | null
): Promise<DecodeAudioFileResult> {
  if (!file || file.size <= 0) {
    return { ok: false, error: 'Ses dosyası boş görünüyor.' };
  }
  if (file.size > MAX_AUDIO_FILE_BYTES) {
    return { ok: false, error: 'Ses dosyası boyutu en fazla 25 MB olabilir.' };
  }

  try {
    const rawBytes = await file.arrayBuffer();
    const decoded = await decodeAudioArrayBuffer(rawBytes, ctx);
    if (!decoded.ok) {
      return decoded;
    }
    return {
      ok: true,
      rawBytes,
      buffer: decoded.buffer,
      mono: decoded.mono,
      sampleRate: decoded.sampleRate,
      durationSec: decoded.durationSec
    };
  } catch {
    return {
      ok: false,
      error: 'Ses dosyası okunamadı. Lütfen geçerli bir ses dosyası seçin.'
    };
  }
}
