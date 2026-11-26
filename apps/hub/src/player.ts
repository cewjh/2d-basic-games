import {
  onBridgeMessage,
  sendToGameFrame,
  type GameManifest,
  type GameToHubMessage,
  type HubToGameMessage
} from '@games/core';

type FrameMode = 'portrait' | 'fit';

export class HubPlayer {
  private readonly root: HTMLElement;
  private iframe: HTMLIFrameElement | null = null;
  private stageViewport: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private pauseBtn: HTMLButtonElement | null = null;
  private frameModeBtn: HTMLButtonElement | null = null;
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

  destroy(): void {
    this.cleanupBridge?.();
    this.cleanupBridge = null;
  }

  private renderShell(): void {
    this.root.innerHTML = '';

    const toolbar = document.createElement('header');
    toolbar.className = 'hub-toolbar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'toolbar-group';

    this.frameModeBtn = this.makeButton('9:16 Dikey Çerçeve', () => {
      this.frameMode = this.frameMode === 'portrait' ? 'fit' : 'portrait';
      this.applyFrameMode();
      this.syncToolbarState();
    });

    const resetBtn = this.makeButton('Yeniden Başlat', () => {
      this.paused = false;
      this.send({ type: 'RESET' });
      this.syncToolbarState();
    });

    this.pauseBtn = this.makeButton('Duraklat', () => {
      this.paused = !this.paused;
      this.send({ type: this.paused ? 'PAUSE' : 'RESUME' });
      this.syncToolbarState();
    });

    leftGroup.append(this.frameModeBtn, resetBtn, this.pauseBtn);

    const speedGroup = document.createElement('div');
    speedGroup.className = 'toolbar-group speed-group';
    for (const rate of [0.5, 1, 2]) {
      const btn = this.makeButton(`${rate}×`, () => {
        this.speed = rate;
        this.send({ type: 'SET_SPEED', speed: rate });
        this.syncToolbarState();
      });
      this.speedButtons.set(rate, btn);
      speedGroup.append(btn);
    }

    const rightGroup = document.createElement('div');
    rightGroup.className = 'toolbar-group';

    this.statusEl = document.createElement('span');
    this.statusEl.className = 'bridge-status';
    this.statusEl.textContent = 'Hazır';

    const fullscreenBtn = this.makeButton('Tam Ekran', () => {
      void this.toggleFullscreen();
    });

    rightGroup.append(this.statusEl, fullscreenBtn);
    toolbar.append(leftGroup, speedGroup, rightGroup);

    this.stageViewport = document.createElement('div');
    this.stageViewport.className = 'stage-viewport';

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

    if (!this.currentGame) {
      const empty = document.createElement('div');
      empty.className = 'empty-stage';
      empty.innerHTML = `
        <div class="empty-badge">0 Oyun</div>
        <h2>Henüz oyun eklenmedi</h2>
        <p>Henüz oyun eklenmedi — <code>games/&lt;slug&gt;/game.manifest.json</code> eklendiğinde otomatik görünür.</p>
      `;
      this.stageViewport.append(empty);
      if (this.statusEl) {
        this.statusEl.textContent = 'Oyun bekleniyor';
      }
      return;
    }

    const frameWrap = document.createElement('div');
    frameWrap.className = 'frame-wrap';

    const iframe = document.createElement('iframe');
    iframe.className = 'game-frame';
    iframe.title = this.currentGame.title;
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    iframe.src = this.currentGame.entry;

    this.iframe = iframe;
    frameWrap.append(iframe);
    this.stageViewport.append(frameWrap);
    this.applyFrameMode();

    if (this.statusEl) {
      this.statusEl.textContent = `${this.currentGame.title} yükleniyor…`;
    }
  }

  private applyFrameMode(): void {
    const wrap = this.stageViewport?.querySelector('.frame-wrap');
    if (!wrap) {
      return;
    }
    wrap.classList.toggle('is-portrait', this.frameMode === 'portrait');
    wrap.classList.toggle('is-fit', this.frameMode === 'fit');
  }

  private syncToolbarState(): void {
    const hasGame = Boolean(this.currentGame);

    if (this.frameModeBtn) {
      this.frameModeBtn.textContent =
        this.frameMode === 'portrait' ? '9:16 Dikey Çerçeve' : 'Sığdır';
      this.frameModeBtn.classList.toggle('is-active', this.frameMode === 'portrait');
    }

    if (this.pauseBtn) {
      this.pauseBtn.textContent = this.paused ? 'Devam' : 'Duraklat';
      this.pauseBtn.disabled = !hasGame;
    }

    for (const [rate, btn] of this.speedButtons) {
      btn.classList.toggle('is-active', this.speed === rate);
      btn.disabled = !hasGame;
    }
  }

  private handleBridgeMessage(msg: GameToHubMessage): void {
    if (!this.statusEl) {
      return;
    }
    switch (msg.type) {
      case 'READY':
        this.statusEl.textContent = `Bağlı: ${msg.gameId}`;
        this.send({ type: 'SET_SPEED', speed: this.speed });
        break;
      case 'STATS_UPDATE':
        this.statusEl.textContent = 'Canlı maç';
        break;
      case 'MATCH_END':
        this.statusEl.textContent = 'Maç tamamlandı';
        break;
    }
  }

  private send(msg: HubToGameMessage): void {
    if (!this.iframe) {
      return;
    }
    sendToGameFrame(this.iframe, msg);
  }

  private async toggleFullscreen(): Promise<void> {
    if (!this.stageViewport) {
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (typeof this.stageViewport.requestFullscreen === 'function') {
      await this.stageViewport.requestFullscreen();
    }
  }

  private makeButton(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toolbar-btn';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }
}
