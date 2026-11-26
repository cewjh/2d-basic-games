import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  onBridgeMessage,
  sendToGameFrame,
  sendToParent,
  type HubToGameMessage
} from '@games/core';

describe('GameBridge', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('no-ops safely in headless Node without window', () => {
    expect(() => sendToParent({ type: 'READY', gameId: 'weapon-ball' })).not.toThrow();
    const unsubscribe = onBridgeMessage(() => {});
    expect(() => unsubscribe()).not.toThrow();
  });

  it('sends messages to game iframe contentWindow', () => {
    const postMessage = vi.fn();
    const fakeIframe = {
      contentWindow: { postMessage }
    } as unknown as HTMLIFrameElement;

    sendToGameFrame(fakeIframe, { type: 'SET_SPEED', speed: 2 });
    expect(postMessage).toHaveBeenCalledWith({ type: 'SET_SPEED', speed: 2 }, '*');
  });

  it('filters bridge messages and supports listener cleanup', () => {
    const listeners = new Map<string, Set<(ev: MessageEvent) => void>>();
    const parentPostMessage = vi.fn();

    const fakeWindow = {
      parent: { postMessage: parentPostMessage },
      addEventListener(type: string, fn: (ev: MessageEvent) => void) {
        let set = listeners.get(type);
        if (!set) {
          set = new Set();
          listeners.set(type, set);
        }
        set.add(fn);
      },
      removeEventListener(type: string, fn: (ev: MessageEvent) => void) {
        listeners.get(type)?.delete(fn);
      }
    };

    vi.stubGlobal('window', fakeWindow);

    sendToParent({ type: 'READY', gameId: 'weapon-ball' });
    expect(parentPostMessage).toHaveBeenCalledWith(
      { type: 'READY', gameId: 'weapon-ball' },
      '*'
    );

    const received: HubToGameMessage[] = [];
    const unsubscribe = onBridgeMessage<HubToGameMessage>((msg) => {
      received.push(msg);
    });

    for (const fn of listeners.get('message') ?? []) {
      fn({ data: { foo: 'bar' } } as MessageEvent);
      fn({ data: { type: 'UNKNOWN' } } as MessageEvent);
      fn({ data: { type: 'PAUSE' } } as MessageEvent);
    }
    expect(received).toEqual([{ type: 'PAUSE' }]);

    unsubscribe();
    for (const fn of listeners.get('message') ?? []) {
      fn({ data: { type: 'RESUME' } } as MessageEvent);
    }
    expect(received).toEqual([{ type: 'PAUSE' }]);
  });
});
