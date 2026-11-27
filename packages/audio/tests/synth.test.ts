import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProceduralAudio } from '@games/audio';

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
    }).not.toThrow();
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
    expect(createdOscillators.length).toBe(beforeMutedCount);
  });
});
