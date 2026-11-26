export interface TimedEvent<T> {
  tick: number;
  timeSec: number;
  payload: T;
}

/**
 * Deterministic event ledger supporting both incremental draining (audio/FX) and full replay inspection.
 */
export class EventLedger<T> {
  private _history: TimedEvent<T>[] = [];
  private _pending: TimedEvent<T>[] = [];

  record(tick: number, timeSec: number, payload: T): TimedEvent<T> {
    const entry: TimedEvent<T> = { tick, timeSec, payload };
    this._history.push(entry);
    this._pending.push(entry);
    return entry;
  }

  drain(): TimedEvent<T>[] {
    if (this._pending.length === 0) {
      return [];
    }
    const drained = this._pending;
    this._pending = [];
    return drained;
  }

  all(): readonly TimedEvent<T>[] {
    return this._history.slice();
  }

  clear(): void {
    this._history = [];
    this._pending = [];
  }
}
