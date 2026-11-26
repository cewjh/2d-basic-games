import { describe, expect, it } from 'vitest';
import { EventLedger } from '@games/core';

describe('EventLedger', () => {
  it('records, drains pending events, and preserves full history', () => {
    const ledger = new EventLedger<{ kind: string }>();

    ledger.record(1, 0.01, { kind: 'bounce' });
    ledger.record(2, 0.02, { kind: 'parry' });

    const firstDrain = ledger.drain();
    expect(firstDrain).toHaveLength(2);
    expect(firstDrain[0]?.payload.kind).toBe('bounce');
    expect(ledger.drain()).toHaveLength(0);

    ledger.record(3, 0.03, { kind: 'hit' });
    expect(ledger.drain()).toHaveLength(1);
    expect(ledger.all()).toHaveLength(3);

    ledger.clear();
    expect(ledger.all()).toHaveLength(0);
    expect(ledger.drain()).toHaveLength(0);
  });
});
