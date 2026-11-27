import { afterEach, describe, expect, it, vi } from 'vitest';
import { midiToFreq, ProceduralAudio } from '@games/audio';

describe('ProceduralAudio', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('safely no-ops in headless Node without throwing', () => {
    const audio = new ProceduralAudio();
    expect(audio.unlock()).toBe(false);
    expect(() => {
      audio.playBounce();
      audio.playParry();
      audio.playHit();
      audio.playExplosion();
      audio.playPickup();
      audio.playWheelTick();
      audio.playWin();
      audio.playBlockHit();
      audio.playBlockHit(1.8, 0.9);
      audio.playLaser(0.7);
      audio.playNote(440, 'marimba');
      audio.playNote(523.25, 'bell', 0.25, 0.8);
      audio.playNote(659.25, 'synth', 0.2, 0.9);
      audio.playRingBreak(0.6, 0.9);
    }).not.toThrow();
  });

  it('converts MIDI note numbers to Hz with safe clamping and fallback', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    expect(midiToFreq(60)).toBeCloseTo(261.625565, 4);
    expect(midiToFreq(72)).toBeCloseTo(523.251131, 4);
    expect(midiToFreq(Number.NaN)).toBeCloseTo(midiToFreq(60), 5);
    expect(midiToFreq(0)).toBeCloseTo(midiToFreq(12), 5);
    expect(midiToFreq(200)).toBeCloseTo(midiToFreq(127), 5);
  });

  it('tracks mute state cleanly', () => {
    const audio = new ProceduralAudio();
    expect(audio.isMuted()).toBe(false);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    audio.setMuted(false);
    expect(audio.isMuted()).toBe(false);
  });

  it('uses exponential envelopes when AudioContext is present and respects mute', () => {
    const expRampCalls: Array<[number, number]> = [];
    const setFreqCalls: number[] = [];
    const createdOscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> =
      [];

    class MockAudioContext {
      currentTime = 0;
      state: AudioContextState = 'suspended';
      destination = {} as AudioDestinationNode;
      resume = vi.fn(async () => {
        this.state = 'running';
      });
      createOscillator = vi.fn(() => {
        const osc = {
          type: 'sine' as OscillatorType,
          frequency: {
            setValueAtTime: vi.fn((value: number) => {
              setFreqCalls.push(value);
            }),
            exponentialRampToValueAtTime: vi.fn()
          },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn()
        };
        createdOscillators.push(osc);
        return osc;
      });
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn((value: number, time: number) => {
            expRampCalls.push([value, time]);
          })
        },
        connect: vi.fn()
      }));
    }

    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    const audio = new ProceduralAudio();
    expect(audio.unlock()).toBe(true);

    audio.playBounce(0.9);
    audio.playParry();
    audio.playHit();
    audio.playExplosion();
    audio.playPickup();
    audio.playWheelTick();
    audio.playWin();

    const beforeBlockHitFreqIdx = setFreqCalls.length;
    audio.playBlockHit(1.0, 0.7);
    const lowPitchFirstFreq = setFreqCalls[beforeBlockHitFreqIdx]!;

    const beforeHighPitchFreqIdx = setFreqCalls.length;
    audio.playBlockHit(2.0, 0.8);
    const highPitchFirstFreq = setFreqCalls[beforeHighPitchFreqIdx]!;
    expect(highPitchFirstFreq).toBeGreaterThan(lowPitchFirstFreq);

    const beforeLaserCount = createdOscillators.length;
    audio.playLaser(0.6);
    expect(createdOscillators.length).toBeGreaterThan(beforeLaserCount);

    expect(createdOscillators.length).toBeGreaterThan(0);
    expect(expRampCalls.length).toBeGreaterThan(0);

    const beforeMutedCount = createdOscillators.length;
    audio.setMuted(true);
    audio.playBounce();
    audio.playWin();
    audio.playBlockHit(1.4, 0.8);
    audio.playLaser(0.9);
    audio.playNote(440, 'marimba');
    audio.playNote(523.25, 'bell');
    audio.playNote(659.25, 'synth');
    audio.playRingBreak(0.5, 0.8);
    expect(createdOscillators.length).toBe(beforeMutedCount);
  });

  it('lazily routes audio through a DynamicsCompressorNode when supported', () => {
    const gainTargets: unknown[] = [];
    const compTargets: unknown[] = [];
    const compNode = {
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 0 },
      attack: { value: 0 },
      release: { value: 0 },
      connect: vi.fn((dest: unknown) => {
        compTargets.push(dest);
      })
    };

    class MockCompressorAudioContext {
      currentTime = 0;
      state: AudioContextState = 'running';
      destination = { kind: 'destination' } as unknown as AudioDestinationNode;
      createDynamicsCompressor = vi.fn(() => compNode);
      createOscillator = vi.fn(() => ({
        type: 'sine' as OscillatorType,
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn()
        },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn()
      }));
      createGain = vi.fn(() => ({
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn()
        },
        connect: vi.fn((dest: unknown) => {
          gainTargets.push(dest);
        })
      }));
    }

    const mockCtx = new MockCompressorAudioContext();
    vi.stubGlobal('window', {
      AudioContext: vi.fn(() => mockCtx)
    });

    const audio = new ProceduralAudio();
    expect(audio.unlock()).toBe(true);
    audio.playNote(midiToFreq(69), 'marimba', 0.24, 0.8);
    audio.playNote(midiToFreq(72), 'bell', 0.24, 0.8);
    audio.playNote(midiToFreq(76), 'synth', 0.24, 0.8);
    audio.playRingBreak(0.75, 0.9);

    expect(mockCtx.createDynamicsCompressor).toHaveBeenCalledTimes(1);
    expect(compTargets).toEqual([mockCtx.destination]);
    expect(gainTargets.length).toBeGreaterThan(0);
    for (const target of gainTargets) {
      expect(target).toBe(compNode);
    }
  });
});
