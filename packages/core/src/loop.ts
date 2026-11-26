export interface FixedStepOptions {
  hz?: number;
  maxSubSteps?: number;
}

/**
 * Deterministic fixed-timestep simulation clock with hitstop freeze and spiral-of-death protection.
 */
export class FixedStepClock {
  public readonly dt: number;
  private readonly maxSubSteps: number;
  private _tick = 0;
  private _elapsedSec = 0;
  private _accumulator = 0;
  private _hitstopRemainingSec = 0;

  constructor(options: FixedStepOptions = {}) {
    const hz = options.hz ?? 120;
    const maxSubSteps = options.maxSubSteps ?? 8;

    if (!Number.isFinite(hz) || hz <= 0) {
      throw new RangeError(`Invalid FixedStepClock hz: ${hz}`);
    }
    if (!Number.isInteger(maxSubSteps) || maxSubSteps < 1) {
      throw new RangeError(`Invalid FixedStepClock maxSubSteps: ${maxSubSteps}`);
    }

    this.dt = 1 / hz;
    this.maxSubSteps = maxSubSteps;
  }

  get tick(): number {
    return this._tick;
  }

  get elapsedSec(): number {
    return this._elapsedSec;
  }

  get hitstopRemainingSec(): number {
    return this._hitstopRemainingSec;
  }

  triggerHitstop(durationSec: number): void {
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      return;
    }
    this._hitstopRemainingSec = Math.max(this._hitstopRemainingSec, durationSec);
  }

  reset(): void {
    this._tick = 0;
    this._elapsedSec = 0;
    this._accumulator = 0;
    this._hitstopRemainingSec = 0;
  }

  advance(frameDeltaSec: number, onStep: (dt: number, tick: number) => void): number {
    if (!Number.isFinite(frameDeltaSec) || frameDeltaSec <= 0) {
      return 0;
    }

    let remainingDelta = frameDeltaSec;
    if (this._hitstopRemainingSec > 0) {
      const consumed = Math.min(this._hitstopRemainingSec, remainingDelta);
      this._hitstopRemainingSec -= consumed;
      remainingDelta -= consumed;
      if (this._hitstopRemainingSec > 0 || remainingDelta <= 0) {
        return 0;
      }
    }

    this._accumulator += remainingDelta;
    let steps = 0;

    while (
      this._accumulator >= this.dt &&
      steps < this.maxSubSteps &&
      this._hitstopRemainingSec <= 0
    ) {
      this._accumulator -= this.dt;
      this._tick += 1;
      this._elapsedSec = this._tick * this.dt;
      steps += 1;
      onStep(this.dt, this._tick);
    }

    // Clamp excess accumulated time when hitting maxSubSteps to prevent spiral of death.
    if (steps >= this.maxSubSteps && this._accumulator >= this.dt) {
      this._accumulator = 0;
    }

    return steps;
  }
}
