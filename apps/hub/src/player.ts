import {
  onBridgeMessage,
  sendToGameFrame,
  type GameManifest,
  type GameToHubMessage,
  type HubToGameMessage
} from '@games/core';
import { createIcon } from './icons';

type FrameMode = 'portrait' | 'fit';

export class HubPlayer {
  private readonly root: HTMLElement;
  private iframe: HTMLIFrameElement | null = null;
  private stageViewport: HTMLElement | null = null;
  private pauseBtn: HTMLButtonElement | null = null;
  private resetBtn: HTMLButtonElement | null = null;
  private fullscreenBtn: HTMLButtonElement | null = null;
  private portraitBtn: HTMLButtonElement | null = null;
  private fitBtn: HTMLButtonElement | null = null;
  private speedButtons = new Map<number, HTMLButtonElement>();
  private currentGame: GameManifest | null = null;
  private frameMode: FrameMode = 'portrait';
  private paused = false;
  private speed = 1;
  private cleanupBridge: (() => void) | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.renderShell();
    this.cleanupBridge = onBridgeMessage<GameToHubMessage>((msg) => {
      this.handleBridgeMessage(msg);
    });
  }

  selectGame(game: GameManifest | null): void {
    this.currentGame = game;
    this.paused = false;
    this.speed = 1;
    this.renderStage();
    this.syncToolbarState();
  }

  toggleFrameMode(): void {
    this.frameMode = this.frameMode === 'portrait' ? 'fit' : 'portrait';
    this.applyFrameMode();
    this.syncToolbarState();
  }

  setFrameMode(mode: FrameMode): void {
    if (this.frameMode === mode) {
      return;
    }
    this.frameMode = mode;
    this.applyFrameMode();
    this.syncToolbarState();
  }

  togglePause(): void {
    if (!this.currentGame) {
      return;
    }
    this.paused = !this.paused;
    this.send({ type: this.paused ? 'PAUSE' : 'RESUME' });
    this.syncToolbarState();
  }

  resetGame(): void {
    if (!this.currentGame) {
      return;
    }
    this.paused = false;
    this.send({ type: 'RESET' });
    this.syncToolbarState();
  }

  setSpeed(rate: number): void {
    if (!this.currentGame) {
      return;
    }
    this.speed = rate;
    this.send({ type: 'SET_SPEED', speed: rate });
    this.syncToolbarState();
  }

  async toggleFullscreen(): Promise<void> {
    if (!this.stageViewport) {
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (typeof this.stageViewport.requestFullscreen === 'function') {
      await this.stageViewport.requestFullscreen();
    }
    this.syncToolbarState();
  }

  destroy(): void {
    this.cleanupBridge?.();
    this.cleanupBridge = null;
  }

  private renderShell(): void {
    this.root.innerHTML = '';

    const toolbar = document.createElement('header');
    toolbar.className = 'hub-toolbar';

    // Left: Playback & Speed
    const leftGroup = document.createElement('div');
    leftGroup.className = 'toolbar-group';

    this.pauseBtn = this.makeActionButton('Duraklat', 'pause', () => {
      this.togglePause();
    });
    this.resetBtn = this.makeActionButton('Yeniden Başlat', 'reset', () => {
      this.resetGame();
    });

    const speedSegment = document.createElement('div');
    speedSegment.className = 'segmented-control';
    speedSegment.setAttribute('role', 'group');
    speedSegment.setAttribute('aria-label', 'Oyun hızı');

    for (const rate of [0.5, 1, 2]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn is-mono';
      btn.textContent = `${rate}×`;
      btn.addEventListener('click', () => {
        this.setSpeed(rate);
      });
      this.speedButtons.set(rate, btn);
      speedSegment.append(btn);
    }

    leftGroup.append(this.pauseBtn, this.resetBtn, speedSegment);

    // Right: Aspect & Fullscreen
    const rightGroup = document.createElement('div');
    rightGroup.className = 'toolbar-group';

    const modeSegment = document.createElement('div');
    modeSegment.className = 'segmented-control';
    modeSegment.setAttribute('role', 'group');
    modeSegment.setAttribute('aria-label', 'Sahne oranı');

    this.portraitBtn = this.makeSegmentButton('9:16', 'portraitFrame', () => {
      this.setFrameMode('portrait');
    });
    this.fitBtn = this.makeSegmentButton('Sığdır', 'fitFrame', () => {
      this.setFrameMode('fit');
    });
    modeSegment.append(this.portraitBtn, this.fitBtn);

    this.fullscreenBtn = this.makeActionButton('Tam Ekran', 'fullscreen', () => {
      void this.toggleFullscreen();
    });

    rightGroup.append(modeSegment, this.fullscreenBtn);
    toolbar.append(leftGroup, rightGroup);

    this.stageViewport = document.createElement('div');
    this.stageViewport.id = 'hub-stage';
    this.stageViewport.className = 'stage-viewport';
    this.stageViewport.tabIndex = -1;

    this.root.append(toolbar, this.stageViewport);
    this.renderStage();
    this.syncToolbarState();
  }

  private renderStage(): void {
    if (!this.stageViewport) {
      return;
    }
    this.stageViewport.innerHTML = '';
    this.iframe = null;

    const bezel = document.createElement('div');
    bezel.className = 'monitor-bezel';

    const screen = document.createElement('div');
    screen.className = 'bezel-screen';

    if (!this.currentGame) {
      const standby = document.createElement('div');
      standby.className = 'standby-card';

      const emblem = document.createElement('div');
      emblem.className = 'standby-emblem';
      emblem.append(createIcon('signal', { size: 24 }));

      const heading = document.createElement('h2');
      heading.textContent = 'Henüz Oyun Yok';

      const desc = document.createElement('p');
      desc.textContent = 'Yeni bir oyun eklendiğinde burada oynayabilirsin.';

      standby.append(emblem, heading, desc);
      screen.append(standby);
    } else {
      const iframe = document.createElement('iframe');
      iframe.className = 'game-frame';
      iframe.title = this.currentGame.title;
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      iframe.src = this.currentGame.entry;

      this.iframe = iframe;
      screen.append(iframe);
    }

    bezel.append(screen);
    this.stageViewport.append(bezel);
    this.applyFrameMode();
  }

  private applyFrameMode(): void {
    const bezel = this.stageViewport?.querySelector('.monitor-bezel');
    if (!bezel) {
      return;
    }
    bezel.classList.toggle('is-portrait', this.frameMode === 'portrait');
    bezel.classList.toggle('is-fit', this.frameMode === 'fit');
  }

  private syncToolbarState(): void {
    const hasGame = Boolean(this.currentGame);

    if (this.portraitBtn && this.fitBtn) {
      const isPortrait = this.frameMode === 'portrait';
      this.portraitBtn.classList.toggle('is-active', isPortrait);
      this.portraitBtn.setAttribute('aria-pressed', String(isPortrait));
      this.fitBtn.classList.toggle('is-active', !isPortrait);
      this.fitBtn.setAttribute('aria-pressed', String(!isPortrait));
    }

    if (this.pauseBtn) {
      this.updateButtonContent(
        this.pauseBtn,
        this.paused ? 'play' : 'pause',
        this.paused ? 'Devam' : 'Duraklat'
      );
      this.pauseBtn.classList.toggle('is-active', this.paused);
      this.pauseBtn.setAttribute('aria-pressed', String(this.paused));
      this.pauseBtn.disabled = !hasGame;
    }

    if (this.resetBtn) {
      this.resetBtn.disabled = !hasGame;
    }

    for (const [rate, btn] of this.speedButtons) {
      const active = this.speed === rate;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = !hasGame;
    }

    if (this.fullscreenBtn) {
      const isFs = Boolean(document.fullscreenElement);
      this.updateButtonContent(
        this.fullscreenBtn,
        isFs ? 'exitFullscreen' : 'fullscreen',
        isFs ? 'Çıkış' : 'Tam Ekran'
      );
      this.fullscreenBtn.setAttribute('aria-pressed', String(isFs));
    }
  }

  private handleBridgeMessage(msg: GameToHubMessage): void {
    switch (msg.type) {
      case 'READY':
        this.send({ type: 'SET_SPEED', speed: this.speed });
        break;
      case 'STATS_UPDATE':
      case 'MATCH_END':
        break;
    }
  }

  private send(msg: HubToGameMessage): void {
    if (!this.iframe) {
      return;
    }
    sendToGameFrame(this.iframe, msg);
  }

  private makeSegmentButton(
    label: string,
    iconName: Parameters<typeof createIcon>[0],
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'seg-btn';
    this.updateButtonContent(btn, iconName, label);
    btn.addEventListener('click', onClick);
    return btn;
  }

  private makeActionButton(
    label: string,
    iconName: Parameters<typeof createIcon>[0],
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toolbar-btn';
    this.updateButtonContent(btn, iconName, label);
    btn.addEventListener('click', onClick);
    return btn;
  }

  private updateButtonContent(
    btn: HTMLButtonElement,
    iconName: Parameters<typeof createIcon>[0],
    label: string
  ): void {
    btn.innerHTML = '';
    btn.append(createIcon(iconName, { size: 15 }), document.createTextNode(label));
  }
}
