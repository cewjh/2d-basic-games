import { describe, expect, it, vi } from 'vitest';
import {
  decodeAudioArrayBuffer,
  MAX_AUDIO_FILE_BYTES
} from '../src/decode';
import {
  CustomAudioPlayer,
  type CustomAudioHost,
  type CustomAudioTrackConfig
} from '../src/slicer';
import {
  createIndexedDbTrackStore,
  createMemoryTrackStore,
  MAX_STORED_TRACKS,
  type StoredAudioTrack
} from '../src/trackStore';

interface MockSourceRecord {
  startCalls: Array<{ when: number; offset?: number; duration?: number }>;
  stopCalls: number[];
  gainValues: Array<{ time: number; value: number }>;
  ramps: Array<{ time: number; value: number }>;
  onended: (() => void) | null;
}

function createMockHost(initialMuted = false): {
  host: CustomAudioHost;
  sources: MockSourceRecord[];
  advanceTime: (dt: number) => void;
  setMuted: (m: boolean) => void;
} {
  let currentTime = 1.0;
  let muted = initialMuted;
  const sources: MockSourceRecord[] = [];
  const masterNode = {} as AudioNode;

  const mockCtx = {
    get currentTime() {
      return currentTime;
    },
    createBufferSource() {
      const rec: MockSourceRecord = {
        startCalls: [],
        stopCalls: [],
        gainValues: [],
        ramps: [],
        onended: null
      };
      sources.push(rec);
      return {
        buffer: null as AudioBuffer | null,
        connect: vi.fn(),
        start(when: number, offset?: number, duration?: number) {
          rec.startCalls.push({ when, offset, duration });
        },
        stop(when: number) {
          rec.stopCalls.push(when);
        },
        set onended(fn: (() => void) | null) {
          rec.onended = fn;
        },
        get onended() {
          return rec.onended;
        }
      } as unknown as AudioBufferSourceNode;
    },
    createGain() {
      const rec = sources[sources.length - 1];
      const gainObj = {
        value: 0,
        setValueAtTime(value: number, time: number) {
          gainObj.value = value;
          rec?.gainValues.push({ time, value });
        },
        linearRampToValueAtTime(value: number, time: number) {
          gainObj.value = value;
          rec?.ramps.push({ time, value });
        },
        cancelScheduledValues: vi.fn()
      };
      return {
        gain: gainObj,
        connect: vi.fn()
      } as unknown as GainNode;
    }
  } as unknown as AudioContext;

  return {
    host: {
      getContext: () => mockCtx,
      getMasterOutputNode: () => masterNode,
      isMuted: () => muted
    },
    sources,
    advanceTime: (dt: number) => {
      currentTime += dt;
    },
    setMuted: (m: boolean) => {
      muted = m;
    }
  };
}

function createFakeAudioBuffer(duration = 4.0, sampleRate = 44100): AudioBuffer {
  const mono = new Float32Array(Math.floor(duration * sampleRate));
  mono[100] = 0.5;
  return {
    duration,
    sampleRate,
    length: mono.length,
    numberOfChannels: 1,
    getChannelData: () => mono
  } as unknown as AudioBuffer;
}

describe('decodeAudioArrayBuffer safety and error handling', () => {
  it('passes a detached-safe copy to decodeAudioData and leaves caller bytes intact', async () => {
    const raw = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
    let receivedBuf: ArrayBuffer | null = null;
    const fakeBuffer = createFakeAudioBuffer(2.0, 22050);
    const fakeCtx = {
      decodeAudioData: vi.fn(async (buf: ArrayBuffer) => {
        receivedBuf = buf;
        return fakeBuffer;
      })
    } as unknown as AudioContext;

    const result = await decodeAudioArrayBuffer(raw, fakeCtx);
    expect(result.ok).toBe(true);
    expect(receivedBuf).not.toBeNull();
    expect(receivedBuf).not.toBe(raw);
    expect(raw.byteLength).toBe(8);
  });

  it('rejects empty/oversized inputs and wraps codec errors in Turkish', async () => {
    const emptyRes = await decodeAudioArrayBuffer(new ArrayBuffer(0));
    expect(emptyRes.ok).toBe(false);

    const oversized = new ArrayBuffer(MAX_AUDIO_FILE_BYTES + 1);
    const oversizedRes = await decodeAudioArrayBuffer(oversized);
    expect(oversizedRes.ok).toBe(false);

    const failingCtx = {
      decodeAudioData: vi.fn(async () => {
        throw new Error('EncodingError');
      })
    } as unknown as AudioContext;

    const failRes = await decodeAudioArrayBuffer(new Uint8Array([9, 9]).buffer, failingCtx);
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.error).toContain('MP3');
    }
  });
});

describe('CustomAudioPlayer onset, flow, voice choke, and headless safety', () => {
  it('no-ops safely in headless mode and when muted or unloaded', () => {
    const headlessPlayer = new CustomAudioPlayer();
    expect(headlessPlayer.triggerBounce()).toBe(false);
    expect(() => headlessPlayer.preview(3)).not.toThrow();

    const { host, setMuted } = createMockHost(true);
    const mutedPlayer = new CustomAudioPlayer(host);
    mutedPlayer.loadBuffer(createFakeAudioBuffer(3), [0.2, 0.8], {
      mode: 'onset',
      sensitivity: 0.6,
      flowStepMs: 240,
      trimStartSec: 0,
      trimEndSec: 3
    });
    expect(mutedPlayer.triggerBounce()).toBe(false);
    setMuted(false);
    expect(mutedPlayer.triggerBounce()).toBe(true);
  });

  it('cycles through clamped onset slices and enforces <= 2 concurrent voices', () => {
    const { host, sources, advanceTime } = createMockHost();
    const player = new CustomAudioPlayer(host);
    const config: CustomAudioTrackConfig = {
      mode: 'onset',
      sensitivity: 0.6,
      flowStepMs: 240,
      trimStartSec: 0.1,
      trimEndSec: 2.5
    };

    player.loadBuffer(createFakeAudioBuffer(4), [0.2, 0.4, 1.8], config);

    expect(player.triggerBounce(0.9)).toBe(true);
    expect(sources[0]!.startCalls[0]!.offset).toBeCloseTo(0.2, 4);
    expect(sources[0]!.startCalls[0]!.duration).toBeCloseTo(0.2 + 0.01, 2);

    advanceTime(0.05);
    expect(player.triggerBounce(0.9)).toBe(true);
    expect(sources[1]!.startCalls[0]!.offset).toBeCloseTo(0.4, 4);
    // Span 1.8 - 0.4 = 1.4s clamped to MAX_ONSET_SLICE_SEC = 0.65s
    expect(sources[1]!.startCalls[0]!.duration).toBeCloseTo(0.65 + 0.01, 2);

    // 3rd rapid bounce chokes oldest voice (#0)
    advanceTime(0.05);
    expect(player.triggerBounce(0.9)).toBe(true);
    expect(sources[0]!.stopCalls.length).toBeGreaterThanOrEqual(2);
    expect(sources[2]!.startCalls[0]!.offset).toBeCloseTo(1.8, 4);

    // 4th wraps to index 0, and resetCursor resets to 0
    advanceTime(1.0);
    expect(player.triggerBounce(0.9)).toBe(true);
    expect(sources[3]!.startCalls[0]!.offset).toBeCloseTo(0.2, 4);
  });

  it('advances continuous flow cursor inside trim window and wraps cleanly', () => {
    const { host, sources, advanceTime } = createMockHost();
    const player = new CustomAudioPlayer(host);
    player.loadBuffer(createFakeAudioBuffer(4), [], {
      mode: 'flow',
      sensitivity: 0.6,
      flowStepMs: 250,
      trimStartSec: 1.0,
      trimEndSec: 1.45
    });

    expect(player.triggerBounce(0.8)).toBe(true);
    expect(sources[0]!.startCalls[0]!.offset).toBeCloseTo(1.0, 4);

    advanceTime(0.3);
    expect(player.triggerBounce(0.8)).toBe(true);
    expect(sources[1]!.startCalls[0]!.offset).toBeCloseTo(1.25, 4);

    // Next cursor 1.50 >= trimEndSec 1.45 -> wraps back to trimStartSec 1.0
    advanceTime(0.3);
    expect(player.triggerBounce(0.8)).toBe(true);
    expect(sources[2]!.startCalls[0]!.offset).toBeCloseTo(1.0, 4);

    player.updateConfig({
      mode: 'flow',
      sensitivity: 0.6,
      flowStepMs: 200,
      trimStartSec: 0.5,
      trimEndSec: 2.0
    });
    player.resetCursor();
    advanceTime(0.3);
    expect(player.triggerBounce(0.8)).toBe(true);
    expect(sources[3]!.startCalls[0]!.offset).toBeCloseTo(0.5, 4);
  });
});

describe('TrackStore CRUD, isolation, and MAX_STORED_TRACKS cap', () => {
  function makeTrack(id: string, createdAt: number): StoredAudioTrack {
    const rawBytes = new Uint8Array([createdAt & 0xff, 1, 2, 3]).buffer;
    return {
      id,
      name: `track-${id}.mp3`,
      mimeType: 'audio/mpeg',
      byteLength: rawBytes.byteLength,
      durationSec: 4.5,
      sampleRate: 44100,
      peaks: [0.2, 0.8, 0.4],
      onsetsSec: [0.2, 0.7],
      config: {
        mode: 'onset',
        sensitivity: 0.6,
        flowStepMs: 240,
        trimStartSec: 0,
        trimEndSec: 4.5
      },
      createdAt,
      rawBytes
    };
  }

  it('supports CRUD, config updates, and max-track eviction in memory & Node IndexedDB fallback', async () => {
    const store = createMemoryTrackStore();
    const idbFallbackStore = createIndexedDbTrackStore();

    for (let i = 1; i <= MAX_STORED_TRACKS + 2; i += 1) {
      await store.saveTrack(makeTrack(`t${i}`, i * 100));
    }

    const list = await store.listTracks();
    expect(list).toHaveLength(MAX_STORED_TRACKS);
    expect(list.some((t) => t.id === 't1')).toBe(false);
    expect(list.some((t) => t.id === 't2')).toBe(false);
    expect(list[0]!.id).toBe(`t${MAX_STORED_TRACKS + 2}`);

    const fetched = await store.getTrack('t5');
    expect(fetched?.rawBytes.byteLength).toBe(4);

    const updated = await store.updateTrackConfig(
      't5',
      {
        mode: 'flow',
        sensitivity: 0.8,
        flowStepMs: 180,
        trimStartSec: 0.5,
        trimEndSec: 4.0
      },
      [0.6, 1.2]
    );
    expect(updated?.config.mode).toBe('flow');
    expect(updated?.onsetsSec).toEqual([0.6, 1.2]);

    const afterDelete = await store.deleteTrack('t5');
    expect(afterDelete.some((t) => t.id === 't5')).toBe(false);

    // Node fallback of createIndexedDbTrackStore works identically
    await idbFallbackStore.saveTrack(makeTrack('node-1', 1000));
    expect((await idbFallbackStore.listTracks()).map((t) => t.id)).toEqual(['node-1']);
  });
});
