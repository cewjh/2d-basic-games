export type HubToGameMessage =
  | { type: 'INIT_SCENARIO'; payload: unknown }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'RESET' }
  | { type: 'SET_SPEED'; speed: number };

export type GameToHubMessage =
  | { type: 'READY'; gameId: string }
  | { type: 'STATS_UPDATE'; payload: Record<string, unknown> }
  | { type: 'MATCH_END'; payload: Record<string, unknown> };

const KNOWN_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  'INIT_SCENARIO',
  'PAUSE',
  'RESUME',
  'RESET',
  'SET_SPEED',
  'READY',
  'STATS_UPDATE',
  'MATCH_END'
]);

function isBridgeEnvelope(data: unknown): data is { type: string } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const type = (data as { type?: unknown }).type;
  return typeof type === 'string' && KNOWN_MESSAGE_TYPES.has(type);
}

export function sendToParent(msg: GameToHubMessage, targetOrigin = '*'): void {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) {
    return;
  }
  window.parent.postMessage(msg, targetOrigin);
}

export function sendToGameFrame(
  iframe: HTMLIFrameElement,
  msg: HubToGameMessage,
  targetOrigin = '*'
): void {
  iframe.contentWindow?.postMessage(msg, targetOrigin);
}

export function onBridgeMessage<T>(handler: (msg: T) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const listener = (event: MessageEvent): void => {
    if (!isBridgeEnvelope(event.data)) {
      return;
    }
    handler(event.data as T);
  };

  window.addEventListener('message', listener);
  return () => {
    window.removeEventListener('message', listener);
  };
}
