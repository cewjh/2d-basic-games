import type { HpDisplayMode } from '@games/core';
import { createProceduralEmblemDataUrl } from '../render/assets';
import { TERRITORY_THEMES } from '../render/themes';
import {
  cloneScenario,
  normalizeScenario,
  type EmblemId,
  type GridSize,
  type MapLayout,
  type RpsRule,
  type ScenarioConfig,
  type TeamConfig,
  type TerritoryMode,
  type ThemeId
} from '../sim';
import { exportScenarioJson, parseScenarioJson } from './storage';

type IconName =
  | 'play'
  | 'pause'
  | 'reset'
  | 'volumeOn'
  | 'volumeOff'
  | 'sliders'
  | 'close'
  | 'dice'
  | 'upload'
  | 'spark'
  | 'plus'
  | 'trash'
  | 'download'
  | 'copy'
  | 'check'
  | 'chevronDown'
  | 'eye'
  | 'eyeOff';

type DrawerTab = 'teams' | 'map';

const MODE_LABELS: ReadonlyArray<{ id: TerritoryMode; label: string }> = [
  { id: 'pong-wars', label: 'Bölge Savaşı' },
  { id: 'cannon-wheel', label: 'Çark Topçusu' },
  { id: 'rps-arena', label: 'Taş-Kağıt-Makas' },
  { id: 'swarm-clash', label: 'Sürü Savaşı' }
];

const LAYOUT_LABELS: ReadonlyArray<{ id: MapLayout; label: string }> = [
  { id: 'split', label: 'Dinamik Alan' },
  { id: 'quadrants', label: 'Dört Bölge' },
  { id: 'asymmetric', label: '%12 Geri Dönüş' },
  { id: 'pillars', label: 'Sütunlu Arena' },
  { id: 'cross-walls', label: 'Çapraz Kapılar' }
];

const EMBLEM_LABELS: ReadonlyArray<{ id: EmblemId; label: string }> = [
  { id: 'none', label: 'Yok' },
  { id: 'crown', label: 'Taç' },
  { id: 'star', label: 'Yıldız' },
  { id: 'shield', label: 'Kalkan' },
  { id: 'bolt', label: 'Şimşek' },
  { id: 'rock', label: 'Taş' },
  { id: 'paper', label: 'Kağıt' },
  { id: 'scissors', label: 'Makas' }
];

const DEFAULT_ADD_TEAM_COLORS = ['#FF4D2E', '#38BDF8', '#FACC15', '#D946EF'] as const;

function createIcon(name: IconName, size = 16): SVGSVGElement {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const paths: Record<IconName, string[]> = {
    play: ['M6 4l14 8-14 8V4z'],
    pause: ['M6 4h4v16H6z', 'M14 4h4v16h-4z'],
    reset: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5'],
    volumeOn: [
      'M11 5L6 9H2v6h4l5 4V5z',
      'M15.5 8.5a5 5 0 0 1 0 7',
      'M18.5 5.5a9 9 0 0 1 0 13'
    ],
    volumeOff: ['M11 5L6 9H2v6h4l5 4V5z', 'M22 9l-6 6', 'M16 9l6 6'],
    sliders: [
      'M4 21v-7',
      'M4 10V3',
      'M12 21v-9',
      'M12 8V3',
      'M20 21v-5',
      'M20 12V3',
      'M2 14h4',
      'M10 8h4',
      'M18 16h4'
    ],
    close: ['M18 6L6 18', 'M6 6l12 12'],
    dice: [
      'M4 4h16v16H4z',
      'M8.5 8.5h.01',
      'M15.5 8.5h.01',
      'M12 12h.01',
      'M8.5 15.5h.01',
      'M15.5 15.5h.01'
    ],
    upload: [
      'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
      'M17 8l-5-5-5 5',
      'M12 3v12'
    ],
    spark: ['M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z'],
    plus: ['M12 5v14', 'M5 12h14'],
    trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6', 'M14 11v6'],
    download: [
      'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
      'M7 10l5 5 5-5',
      'M12 15V3'
    ],
    copy: [
      'M8 8h12v12H8z',
      'M4 16H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v1'
    ],
    check: ['M20 6L9 17l-5-5'],
    chevronDown: ['M6 9l6 6 6-6'],
    eye: [
      'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z',
      'M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0'
    ],
    eyeOff: [
      'M17.94 17.94A10.07 10.07 0 0 1 12 19c-6.4 0-10-7-10-7a18.4 18.4 0 0 1 5.06-5.94',
      'M9.9 4.24A9.12 9.12 0 0 1 12 5c6.4 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19',
      'M14.12 14.12a3 3 0 1 1-4.24-4.24',
      'M2 2l20 20'
    ]
  };

  for (const d of paths[name]) {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export interface ControlsCallbacks {
  onSelectScenario: (scenarioId: string) => void;
  onTogglePause: () => void;
  onReset: () => void;
  onToggleMute: () => void;
  onSetSpeed: (speed: number) => void;
  onToggleSeedLock: (locked: boolean) => void;
  onApplyScenario: (scenario: ScenarioConfig) => void;
  onLiveVisualUpdate: (teams: TeamConfig[], themeId: ThemeId, showEyes: boolean) => void;
  onSaveCustomScenario: (scenario: ScenarioConfig) => void;
  onDeleteCustomScenario: (scenarioId: string) => void;
}

export class TerritoryBattleControls {
  private readonly root: HTMLElement;
  private readonly presets: readonly ScenarioConfig[];
  private customScenarios: readonly ScenarioConfig[];
  private readonly callbacks: ControlsCallbacks;
  private draft: ScenarioConfig;
  private activeTab: DrawerTab = 'teams';
  private expandedTeamId: string | null = null;
  private advancedOpen = false;
  private paused = false;
  private muted = false;
  private speed = 1;
  private seedLocked = false;
  private drawerOpen = false;
  private cleanStage = false;
  private statusNotice: { kind: 'status' | 'error'; text: string } | null = null;
  private seedCopyTimer: number | null = null;
  private fieldIdCounter = 0;
  private readonly objectUrls = new Map<string, string>();
  private readonly keydownHandler: (e: KeyboardEvent) => void;

  private scenarioSelect!: HTMLSelectElement;
  private speedBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private cleanStageBtn!: HTMLButtonElement;
  private deckBtn!: HTMLButtonElement;
  private dockEl!: HTMLDivElement;
  private restoreBtn!: HTMLButtonElement;
  private drawerEl!: HTMLDivElement;
  private tabButtons = new Map<DrawerTab, HTMLButtonElement>();
  private speedButtons = new Map<number, HTMLButtonElement>();
  private drawerBodyEl!: HTMLDivElement;
  private feedbackEl!: HTMLDivElement;
  private primaryBtn!: HTMLButtonElement;
  private secondarySaveBtn!: HTMLButtonElement;
  private deleteBtn!: HTMLButtonElement;

  constructor(
    root: HTMLElement,
    presets: readonly ScenarioConfig[],
    customScenarios: readonly ScenarioConfig[],
    initialScenario: ScenarioConfig,
    callbacks: ControlsCallbacks
  ) {
    this.root = root;
    this.presets = presets;
    this.customScenarios = customScenarios;
    this.callbacks = callbacks;
    this.draft = cloneScenario(initialScenario);

    this.keydownHandler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        this.callbacks.onTogglePause();
      } else if (e.key === 'r' || e.key === 'R') {
        this.callbacks.onReset();
      } else if (e.key === 'm' || e.key === 'M') {
        this.callbacks.onToggleMute();
      } else if (e.key === 'h' || e.key === 'H') {
        this.toggleCleanStage();
      } else if (e.key === 'Escape' && this.drawerOpen) {
        this.toggleDrawer(false);
      }
    };
    window.addEventListener('keydown', this.keydownHandler);

    this.renderShell();
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  setScenario(scenario: ScenarioConfig): void {
    this.draft = cloneScenario(scenario);
    this.expandedTeamId = null;
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  setCustomScenarios(customScenarios: readonly ScenarioConfig[]): void {
    this.customScenarios = customScenarios;
    this.renderScenarioOptions();
    this.syncState();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncState();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncState();
  }

  setSpeed(speed: number): void {
    this.speed = speed;
    this.syncState();
  }

  setSeedLocked(locked: boolean): void {
    this.seedLocked = locked;
    if (this.drawerOpen && this.activeTab === 'map') {
      this.renderActiveTab();
    }
    this.syncState();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keydownHandler);
    if (this.seedCopyTimer !== null) {
      window.clearTimeout(this.seedCopyTimer);
      this.seedCopyTimer = null;
    }
    for (const url of this.objectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.objectUrls.clear();
  }

  private copySeedToClipboard(seedValue: string, btn: HTMLButtonElement): void {
    const finishCopy = (ok: boolean): void => {
      if (ok) {
        if (btn.isConnected) {
          btn.replaceChildren(createIcon('check', 16));
        }
        if (this.seedCopyTimer !== null) {
          window.clearTimeout(this.seedCopyTimer);
        }
        this.seedCopyTimer = window.setTimeout(() => {
          if (btn.isConnected) {
            btn.replaceChildren(createIcon('copy', 16));
          }
          this.seedCopyTimer = null;
        }, 1400);
        this.statusNotice = { kind: 'status', text: `Tohum kopyalandı: ${seedValue}` };
      } else {
        this.statusNotice = {
          kind: 'error',
          text: 'Pano erişimi engellendi; tohumu elle kopyalayabilirsin.'
        };
      }
      this.syncState();
    };

    const legacyCopy = (): boolean => {
      try {
        const ta = document.createElement('textarea');
        ta.value = seedValue;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        ta.style.opacity = '0';
        document.body.append(ta);
        ta.select();
        const copied = typeof document.execCommand === 'function' && document.execCommand('copy');
        ta.remove();
        return copied;
      } catch {
        return false;
      }
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(seedValue)
        .then(() => finishCopy(true))
        .catch(() => finishCopy(legacyCopy()));
      return;
    }
    finishCopy(legacyCopy());
  }

  private isSavedCustomId(id: string): boolean {
    return this.customScenarios.some((s) => s.id === id);
  }

  private isPresetId(id: string): boolean {
    return this.presets.some((s) => s.id === id);
  }

  private isCustomDraft(): boolean {
    return (
      this.draft.mode === 'custom' ||
      this.isSavedCustomId(this.draft.id) ||
      !this.isPresetId(this.draft.id)
    );
  }

  private makeIconBtn(icon: IconName, ariaLabel: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tb-btn is-icon';
    btn.setAttribute('aria-label', ariaLabel);
    btn.title = ariaLabel;
    btn.append(createIcon(icon, 16));
    btn.addEventListener('click', onClick);
    return btn;
  }

  private renderShell(): void {
    this.root.innerHTML = '';

    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'tb-drawer';
    this.drawerEl.setAttribute('role', 'dialog');
    this.drawerEl.setAttribute('aria-label', 'Savaş Stüdyosu');

    const drawerHead = document.createElement('div');
    drawerHead.className = 'tb-drawer-head';
    const title = document.createElement('h2');
    title.className = 'tb-drawer-title';
    title.textContent = 'Savaş Stüdyosu';
    const closeBtn = this.makeIconBtn('close', 'Kapat', () => this.toggleDrawer(false));
    drawerHead.append(title, closeBtn);

    const tabBar = document.createElement('div');
    tabBar.className = 'tb-tabs';
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'Stüdyo sekmeleri');

    const tabs: Array<{ id: DrawerTab; label: string }> = [
      { id: 'teams', label: 'Takımlar & Mod' },
      { id: 'map', label: 'Harita & Kurallar' }
    ];
    for (const tabDef of tabs) {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = 'tb-tab';
      tabBtn.setAttribute('role', 'tab');
      tabBtn.textContent = tabDef.label;
      tabBtn.addEventListener('click', () => {
        this.activeTab = tabDef.id;
        this.renderActiveTab();
        this.syncState();
      });
      this.tabButtons.set(tabDef.id, tabBtn);
      tabBar.append(tabBtn);
    }

    this.drawerBodyEl = document.createElement('div');
    this.drawerBodyEl.className = 'tb-drawer-body';

    const footer = document.createElement('div');
    footer.className = 'tb-drawer-foot';

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.hidden = true;

    const footActions = document.createElement('div');
    footActions.className = 'tb-row';

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 'tb-btn is-primary';
    this.primaryBtn.style.flex = '1 1 140px';
    this.primaryBtn.addEventListener('click', () => {
      if (this.isCustomDraft()) {
        const check = normalizeScenario({ ...this.draft, mode: 'custom' });
        if (!check.ok) {
          this.statusNotice = { kind: 'error', text: check.error };
          this.syncState();
          return;
        }
        this.statusNotice = null;
        this.callbacks.onSaveCustomScenario(check.scenario);
        this.toggleDrawer(false);
        return;
      }

      const check = normalizeScenario(this.draft);
      if (!check.ok) {
        this.statusNotice = { kind: 'error', text: check.error };
        this.syncState();
        return;
      }
      this.statusNotice = null;
      this.callbacks.onApplyScenario(check.scenario);
      this.toggleDrawer(false);
    });

    this.secondarySaveBtn = document.createElement('button');
    this.secondarySaveBtn.type = 'button';
    this.secondarySaveBtn.className = 'tb-btn';
    this.secondarySaveBtn.textContent = 'Özel Kaydet';
    this.secondarySaveBtn.addEventListener('click', () => {
      const check = normalizeScenario({ ...this.draft, mode: 'custom' });
      if (!check.ok) {
        this.statusNotice = { kind: 'error', text: check.error };
        this.syncState();
        return;
      }
      this.statusNotice = null;
      this.callbacks.onSaveCustomScenario(check.scenario);
      this.toggleDrawer(false);
    });

    this.deleteBtn = document.createElement('button');
    this.deleteBtn.type = 'button';
    this.deleteBtn.className = 'tb-btn is-icon';
    this.deleteBtn.setAttribute('aria-label', 'Kayıtlı özel senaryoyu sil');
    this.deleteBtn.title = 'Sil';
    this.deleteBtn.append(createIcon('trash', 15));
    this.deleteBtn.addEventListener('click', () => {
      if (!this.isSavedCustomId(this.draft.id)) {
        return;
      }
      const deletedName = this.draft.name;
      this.statusNotice = { kind: 'status', text: `"${deletedName}" silindi.` };
      this.callbacks.onDeleteCustomScenario(this.draft.id);
    });

    footActions.append(this.primaryBtn, this.secondarySaveBtn, this.deleteBtn);
    footer.append(this.feedbackEl, footActions);

    this.drawerEl.append(drawerHead, tabBar, this.drawerBodyEl, footer);

    // Bottom Safe-Dock
    this.dockEl = document.createElement('div');
    this.dockEl.className = 'tb-dock';

    const selectWrap = document.createElement('div');
    selectWrap.className = 'tb-select-wrap';

    this.scenarioSelect = document.createElement('select');
    this.scenarioSelect.className = 'tb-select tb-scenario-select';
    this.scenarioSelect.setAttribute('aria-label', 'Senaryo seç');
    this.scenarioSelect.addEventListener('change', () => {
      if (this.scenarioSelect.value === '__draft__') {
        return;
      }
      this.statusNotice = null;
      this.callbacks.onSelectScenario(this.scenarioSelect.value);
    });

    const selectArrow = document.createElement('span');
    selectArrow.className = 'tb-select-arrow';
    selectArrow.setAttribute('aria-hidden', 'true');
    selectArrow.append(createIcon('chevronDown', 14));
    selectWrap.append(this.scenarioSelect, selectArrow);

    this.speedBtn = document.createElement('button');
    this.speedBtn.type = 'button';
    this.speedBtn.className = 'tb-btn tb-speed-btn';
    this.speedBtn.title = 'Hız (1× / 2×)';
    this.speedBtn.setAttribute('aria-label', 'Simülasyon hızını değiştir');
    this.speedBtn.addEventListener('click', () => {
      this.callbacks.onSetSpeed(this.speed === 2 ? 1 : 2);
    });

    this.pauseBtn = this.makeIconBtn('pause', 'Duraklat / Devam', () => {
      this.callbacks.onTogglePause();
    });

    this.resetBtn = this.makeIconBtn('reset', 'Yeni Maç / Sıfırla (R)', () => {
      this.callbacks.onReset();
    });

    this.muteBtn = this.makeIconBtn('volumeOn', 'Sesi Aç/Kapat', () => {
      this.callbacks.onToggleMute();
    });

    this.cleanStageBtn = this.makeIconBtn('eyeOff', 'Temiz Sahne (H)', () => {
      this.toggleCleanStage(true);
    });

    this.deckBtn = document.createElement('button');
    this.deckBtn.type = 'button';
    this.deckBtn.className = 'tb-btn';
    this.deckBtn.setAttribute('aria-label', 'Savaş Stüdyosu Ayarları');
    const settingsText = document.createElement('span');
    settingsText.className = 'tb-hide-xs';
    settingsText.textContent = 'Ayarlar';
    this.deckBtn.append(createIcon('sliders', 15), settingsText);
    this.deckBtn.addEventListener('click', () => this.toggleDrawer());

    this.restoreBtn = document.createElement('button');
    this.restoreBtn.type = 'button';
    this.restoreBtn.className = 'tb-restore-btn';
    this.restoreBtn.setAttribute('aria-label', 'Kontrolleri göster');
    this.restoreBtn.title = 'Kontrolleri Göster (H)';
    this.restoreBtn.hidden = true;
    this.restoreBtn.append(createIcon('eye', 16));
    this.restoreBtn.addEventListener('click', () => this.toggleCleanStage(false));

    this.dockEl.append(
      selectWrap,
      this.speedBtn,
      this.pauseBtn,
      this.resetBtn,
      this.muteBtn,
      this.cleanStageBtn,
      this.deckBtn
    );
    this.root.append(this.drawerEl, this.dockEl, this.restoreBtn);
  }

  private renderScenarioOptions(): void {
    this.scenarioSelect.innerHTML = '';

    const presetGroup = document.createElement('optgroup');
    presetGroup.label = 'Hazır Senaryolar';
    for (const preset of this.presets) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = preset.name;
      presetGroup.append(opt);
    }
    this.scenarioSelect.append(presetGroup);

    if (this.customScenarios.length > 0) {
      const customGroup = document.createElement('optgroup');
      customGroup.label = 'Özel Senaryolarım';
      for (const custom of this.customScenarios) {
        const opt = document.createElement('option');
        opt.value = custom.id;
        opt.textContent = custom.name;
        customGroup.append(opt);
      }
      this.scenarioSelect.append(customGroup);
    }

    const exists =
      this.presets.some((p) => p.id === this.draft.id) ||
      this.customScenarios.some((c) => c.id === this.draft.id);
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = '__draft__';
      opt.textContent = `${this.draft.name} (Taslak)`;
      this.scenarioSelect.append(opt);
      this.scenarioSelect.value = '__draft__';
    } else {
      this.scenarioSelect.value = this.draft.id;
    }
  }

  private toggleDrawer(force?: boolean): void {
    this.drawerOpen = force !== undefined ? force : !this.drawerOpen;
    if (this.drawerOpen && this.cleanStage) {
      this.cleanStage = false;
    }
    this.drawerEl.classList.toggle('is-open', this.drawerOpen);
    this.syncState();
  }

  private toggleCleanStage(force?: boolean): void {
    this.cleanStage = force !== undefined ? force : !this.cleanStage;
    if (this.cleanStage && this.drawerOpen) {
      this.drawerOpen = false;
      this.drawerEl.classList.remove('is-open');
    }
    this.syncState();
  }

  private renderActiveTab(): void {
    this.drawerBodyEl.innerHTML = '';
    if (this.activeTab === 'teams') {
      this.renderTeamsTab();
    } else {
      this.renderMapTab();
    }
  }

  private emitLiveVisuals(): void {
    this.callbacks.onLiveVisualUpdate(
      this.draft.teams.map((t) => ({ ...t })),
      this.draft.themeId,
      this.draft.rules.showEyes
    );
  }

  private renderTeamsTab(): void {
    // Name input
    const nameSection = document.createElement('div');
    nameSection.className = 'tb-section';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'tb-label';
    nameLabel.htmlFor = 'tb-field-name';
    nameLabel.textContent = 'Senaryo Adı';
    const nameInput = document.createElement('input');
    nameInput.id = 'tb-field-name';
    nameInput.type = 'text';
    nameInput.className = 'tb-input';
    nameInput.maxLength = 42;
    nameInput.value = this.draft.name;
    nameInput.addEventListener('input', () => {
      this.draft.name = nameInput.value;
    });
    nameSection.append(nameLabel, nameInput);

    // Game Mode segmented selector
    const modeSection = document.createElement('div');
    modeSection.className = 'tb-section';
    const modeLabel = document.createElement('div');
    modeLabel.className = 'tb-label';
    modeLabel.textContent = 'Oyun Modu';

    const modeSeg = document.createElement('div');
    modeSeg.className = 'tb-seg is-modes';
    for (const m of MODE_LABELS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tb-btn';
      btn.style.fontSize = '11px';
      btn.textContent = m.label;
      btn.setAttribute('aria-pressed', String(this.draft.gameMode === m.id));
      btn.addEventListener('click', () => {
        if (this.draft.gameMode === m.id) {
          return;
        }
        this.draft.gameMode = m.id;
        if (m.id === 'cannon-wheel') {
          this.draft.rules.capitalCores = true;
          this.draft.rules.mapLayout = 'quadrants';
        } else if (m.id === 'rps-arena') {
          this.draft.rules.mapLayout = 'pillars';
          this.draft.rules.showEyes = false;
        } else if (m.id === 'swarm-clash') {
          this.draft.rules.mapLayout = 'split';
          this.draft.rules.showEyes = false;
        }
        const normalized = normalizeScenario(this.draft);
        if (normalized.ok) {
          this.draft = normalized.scenario;
        }
        this.renderActiveTab();
        this.syncState();
      });
      modeSeg.append(btn);
    }
    modeSection.append(modeLabel, modeSeg);

    // Teams Roster
    const teamsSection = document.createElement('div');
    teamsSection.className = 'tb-section';
    const teamsHead = document.createElement('div');
    teamsHead.className = 'tb-label';
    const teamsTitle = document.createElement('span');
    teamsTitle.textContent = 'Takımlar';
    const countPill = document.createElement('span');
    countPill.className = 'tb-pill-count';
    countPill.textContent = `${this.draft.teams.length}/4`;
    teamsHead.append(teamsTitle, countPill);

    const teamList = document.createElement('div');
    teamList.className = 'tb-team-list';

    const isRps = this.draft.gameMode === 'rps-arena';

    for (let i = 0; i < this.draft.teams.length; i += 1) {
      const team = this.draft.teams[i]!;
      const card = document.createElement('div');
      card.className = 'tb-team-card';

      const row = document.createElement('div');
      row.className = 'tb-team-row';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.className = 'tb-color';
      colorInput.value = team.color;
      colorInput.setAttribute('aria-label', `${team.label} rengi`);
      colorInput.addEventListener('input', () => {
        team.color = colorInput.value;
        this.emitLiveVisuals();
      });

      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'tb-input';
      labelInput.maxLength = 16;
      labelInput.value = team.label;
      labelInput.setAttribute('aria-label', 'Takım adı');
      labelInput.addEventListener('input', () => {
        team.label = labelInput.value;
        this.emitLiveVisuals();
      });

      const emblemSelect = document.createElement('select');
      emblemSelect.className = 'tb-select is-compact';
      emblemSelect.disabled = isRps;
      emblemSelect.setAttribute('aria-label', `${team.label} arması`);
      for (const em of EMBLEM_LABELS) {
        const opt = document.createElement('option');
        opt.value = em.id;
        opt.textContent = em.label;
        emblemSelect.append(opt);
      }
      emblemSelect.value = team.emblem;
      emblemSelect.addEventListener('change', () => {
        team.emblem = emblemSelect.value as EmblemId;
        this.emitLiveVisuals();
      });

      const detailBtn = this.makeIconBtn('sliders', `${team.label} detayları`, () => {
        this.expandedTeamId = this.expandedTeamId === team.id ? null : team.id;
        this.renderActiveTab();
      });
      detailBtn.setAttribute('aria-pressed', String(this.expandedTeamId === team.id));

      const removeBtn = this.makeIconBtn('trash', `${team.label} takımını çıkar`, () => {
        if (this.draft.teams.length <= 2 || isRps) {
          return;
        }
        this.draft.teams.splice(i, 1);
        this.draft.teams.forEach((t, idx) => {
          t.slot = idx + 1;
          t.id = `team-${idx + 1}`;
        });
        this.expandedTeamId = null;
        this.renderActiveTab();
      });
      removeBtn.disabled = isRps || this.draft.teams.length <= 2;

      row.append(colorInput, labelInput, emblemSelect, detailBtn, removeBtn);
      card.append(row);

      if (this.expandedTeamId === team.id) {
        const detail = document.createElement('div');
        detail.className = 'tb-team-detail';

        const avatarRow = document.createElement('div');
        avatarRow.className = 'tb-row';

        const fileLabel = document.createElement('label');
        fileLabel.className = 'tb-file-label';
        fileLabel.append(createIcon('upload', 14), document.createTextNode('Avatar Yükle'));
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.addEventListener('change', () => {
          const file = fileInput.files?.[0];
          if (!file) {
            return;
          }
          const prevUrl = this.objectUrls.get(team.id);
          if (prevUrl) {
            URL.revokeObjectURL(prevUrl);
          }
          const nextUrl = URL.createObjectURL(file);
          this.objectUrls.set(team.id, nextUrl);
          team.avatarUrl = nextUrl;
          team.hpDisplay = team.hpDisplay ?? 'badge';
          this.emitLiveVisuals();
          this.renderActiveTab();
        });
        fileLabel.append(fileInput);

        const genBtn = document.createElement('button');
        genBtn.type = 'button';
        genBtn.className = 'tb-btn';
        genBtn.append(createIcon('spark', 14), document.createTextNode('Arma Üret'));
        genBtn.addEventListener('click', () => {
          team.avatarUrl = createProceduralEmblemDataUrl(team.label, team.color);
          team.hpDisplay = team.hpDisplay ?? 'badge';
          this.emitLiveVisuals();
          this.renderActiveTab();
        });

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'tb-btn';
        clearBtn.textContent = 'Temizle';
        clearBtn.disabled = !team.avatarUrl;
        clearBtn.addEventListener('click', () => {
          const prevUrl = this.objectUrls.get(team.id);
          if (prevUrl) {
            URL.revokeObjectURL(prevUrl);
            this.objectUrls.delete(team.id);
          }
          team.avatarUrl = undefined;
          this.emitLiveVisuals();
          this.renderActiveTab();
        });

        avatarRow.append(fileLabel, genBtn, clearBtn);

        const hpField = document.createElement('div');
        hpField.className = 'tb-field';
        const hpLabel = document.createElement('span');
        hpLabel.className = 'tb-field-label';
        hpLabel.textContent = 'Merkez Can Göstergesi';
        const hpSeg = document.createElement('div');
        hpSeg.className = 'tb-seg';
        const modes: Array<{ id: HpDisplayMode; label: string }> = [
          { id: 'badge', label: 'Rozet' },
          { id: 'ring', label: 'Halka' },
          { id: 'center', label: 'Merkez' }
        ];
        for (const mode of modes) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'tb-btn';
          b.textContent = mode.label;
          b.setAttribute('aria-pressed', String((team.hpDisplay ?? 'badge') === mode.id));
          b.addEventListener('click', () => {
            team.hpDisplay = mode.id;
            this.emitLiveVisuals();
            this.renderActiveTab();
          });
          hpSeg.append(b);
        }
        hpField.append(hpLabel, hpSeg);
        detail.append(avatarRow, hpField);
        card.append(detail);
      }

      teamList.append(card);
    }

    teamsSection.append(teamsHead, teamList);

    if (!isRps && this.draft.teams.length < 4) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'tb-btn';
      addBtn.append(createIcon('plus', 15), document.createTextNode('Takım Ekle'));
      addBtn.addEventListener('click', () => {
        const slot = this.draft.teams.length + 1;
        const color = DEFAULT_ADD_TEAM_COLORS[(slot - 1) % DEFAULT_ADD_TEAM_COLORS.length]!;
        this.draft.teams.push({
          id: `team-${slot}`,
          slot,
          label: `Takım ${slot}`,
          color,
          accentColor: '#F3F4F6',
          hpDisplay: 'badge',
          emblem: 'star'
        });
        this.renderActiveTab();
      });
      teamsSection.append(addBtn);
    }

    // Expressive eyes toggle
    const eyesBtn = document.createElement('button');
    eyesBtn.type = 'button';
    eyesBtn.className = 'tb-btn';
    eyesBtn.textContent = this.draft.rules.showEyes
      ? 'İfadeli Gözler: Açık'
      : 'İfadeli Gözler: Kapalı';
    eyesBtn.setAttribute('aria-pressed', String(this.draft.rules.showEyes));
    eyesBtn.addEventListener('click', () => {
      this.draft.rules.showEyes = !this.draft.rules.showEyes;
      this.emitLiveVisuals();
      this.renderActiveTab();
    });

    this.drawerBodyEl.append(nameSection, modeSection, teamsSection, eyesBtn);
  }

  private renderMapTab(): void {
    // Theme & Layout grid
    const topGrid = document.createElement('div');
    topGrid.className = 'tb-grid-2';

    const themeField = document.createElement('div');
    themeField.className = 'tb-field';
    const themeLabel = document.createElement('label');
    themeLabel.className = 'tb-field-label';
    themeLabel.htmlFor = 'tb-field-theme';
    themeLabel.textContent = 'Görsel Tema';
    const themeSelect = document.createElement('select');
    themeSelect.id = 'tb-field-theme';
    themeSelect.className = 'tb-select';
    for (const theme of Object.values(TERRITORY_THEMES)) {
      const opt = document.createElement('option');
      opt.value = theme.id;
      opt.textContent = theme.label;
      themeSelect.append(opt);
    }
    themeSelect.value = this.draft.themeId;
    themeSelect.addEventListener('change', () => {
      this.draft.themeId = themeSelect.value as ThemeId;
      this.emitLiveVisuals();
    });
    themeField.append(themeLabel, themeSelect);

    const layoutField = document.createElement('div');
    layoutField.className = 'tb-field';
    const layoutLabel = document.createElement('label');
    layoutLabel.className = 'tb-field-label';
    layoutLabel.htmlFor = 'tb-field-layout';
    layoutLabel.textContent = 'Harita Düzeni';
    const layoutSelect = document.createElement('select');
    layoutSelect.id = 'tb-field-layout';
    layoutSelect.className = 'tb-select';
    for (const l of LAYOUT_LABELS) {
      const opt = document.createElement('option');
      opt.value = l.id;
      opt.textContent = l.label;
      layoutSelect.append(opt);
    }
    layoutSelect.value = this.draft.rules.mapLayout;
    layoutSelect.addEventListener('change', () => {
      this.draft.rules.mapLayout = layoutSelect.value as MapLayout;
    });
    layoutField.append(layoutLabel, layoutSelect);

    topGrid.append(themeField, layoutField);
    this.drawerBodyEl.append(topGrid);

    // Mode-specific rules
    if (this.draft.gameMode === 'pong-wars') {
      const pwGrid = document.createElement('div');
      pwGrid.className = 'tb-grid-2';

      pwGrid.append(
        this.makeNumberField('Takım Başı Top (1-6)', this.draft.rules.ballsPerTeam, 1, 6, (v) => {
          this.draft.rules.ballsPerTeam = v;
        }),
        this.makeNumberField('Top Hızı (260-960)', this.draft.rules.ballSpeed, 260, 960, (v) => {
          this.draft.rules.ballSpeed = v;
        })
      );
      this.drawerBodyEl.append(pwGrid);

      const togglesRow = document.createElement('div');
      togglesRow.className = 'tb-row';

      const puBtn = this.makeToggleBtn(
        'Güçlendirmeler',
        this.draft.rules.powerupsEnabled,
        (next) => {
          this.draft.rules.powerupsEnabled = next;
          this.renderActiveTab();
        }
      );
      const coreBtn = this.makeToggleBtn('Başkent Merkezi', this.draft.rules.capitalCores, (next) => {
        this.draft.rules.capitalCores = next;
        this.renderActiveTab();
      });
      const underdogBtn = this.makeToggleBtn(
        'Geriden Hız Desteği',
        this.draft.rules.underdogBoost,
        (next) => {
          this.draft.rules.underdogBoost = next;
          this.renderActiveTab();
        }
      );
      togglesRow.append(puBtn, coreBtn, underdogBtn);
      this.drawerBodyEl.append(togglesRow);

      if (this.draft.rules.capitalCores) {
        this.drawerBodyEl.append(
          this.makeNumberField('Merkez Canı (6-80)', this.draft.rules.coreHp, 6, 80, (v) => {
            this.draft.rules.coreHp = v;
          })
        );
      }
    } else if (this.draft.gameMode === 'cannon-wheel') {
      const cwGrid = document.createElement('div');
      cwGrid.className = 'tb-grid-2';
      cwGrid.append(
        this.makeNumberField('Çark Hızı (°/sn)', this.draft.rules.wheelSpeedDeg, 120, 420, (v) => {
          this.draft.rules.wheelSpeedDeg = v;
        }),
        this.makeNumberField('Merkez Canı (6-80)', this.draft.rules.coreHp, 6, 80, (v) => {
          this.draft.rules.coreHp = v;
        })
      );
      this.drawerBodyEl.append(cwGrid);
    } else {
      const unitGrid = document.createElement('div');
      unitGrid.className = 'tb-grid-2';
      unitGrid.append(
        this.makeNumberField('Grup Birimi (10-40)', this.draft.rules.unitsPerTeam, 10, 40, (v) => {
          this.draft.rules.unitsPerTeam = v;
        }),
        this.makeNumberField('Birim Hızı (120-360)', this.draft.rules.unitSpeed, 120, 360, (v) => {
          this.draft.rules.unitSpeed = v;
        })
      );

      this.drawerBodyEl.append(unitGrid);

      if (this.draft.gameMode === 'swarm-clash') {
        this.drawerBodyEl.append(
          this.makeNumberField(
            'Birim Canı (1-6, 1=Tek Dokunuş)',
            this.draft.rules.unitHp,
            1,
            6,
            (v) => {
              this.draft.rules.unitHp = v;
            }
          )
        );
      }

      const ruleField = document.createElement('div');
      ruleField.className = 'tb-field';
      const ruleLabel = document.createElement('span');
      ruleLabel.className = 'tb-field-label';
      ruleLabel.textContent = 'Temas Kuralı';
      const ruleSeg = document.createElement('div');
      ruleSeg.className = 'tb-seg';
      for (const opt of [
        { id: 'conversion' as RpsRule, label: 'Dönüştürme' },
        { id: 'elimination' as RpsRule, label: 'Eleme' }
      ]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tb-btn';
        b.textContent = opt.label;
        b.setAttribute('aria-pressed', String(this.draft.rules.rpsRule === opt.id));
        b.addEventListener('click', () => {
          this.draft.rules.rpsRule = opt.id;
          this.renderActiveTab();
        });
        ruleSeg.append(b);
      }
      ruleField.append(ruleLabel, ruleSeg);
      this.drawerBodyEl.append(ruleField);
    }

    // Collapsed Gelişmiş Ayarlar
    const adv = document.createElement('details');
    adv.className = 'tb-advanced';
    adv.open = this.advancedOpen;
    adv.addEventListener('toggle', () => {
      this.advancedOpen = adv.open;
    });

    const summary = document.createElement('summary');
    summary.append(document.createTextNode('Gelişmiş Ayarlar'), createIcon('chevronDown', 14));

    const advBody = document.createElement('div');
    advBody.className = 'tb-advanced-body';

    // Playback Speed
    const speedField = document.createElement('div');
    speedField.className = 'tb-field';
    const speedLabel = document.createElement('span');
    speedLabel.className = 'tb-field-label';
    speedLabel.textContent = 'Oynatma Hızı';
    const speedSeg = document.createElement('div');
    speedSeg.className = 'tb-seg';
    this.speedButtons.clear();
    for (const s of [0.5, 1, 2]) {
      const sb = document.createElement('button');
      sb.type = 'button';
      sb.className = 'tb-btn tb-mono';
      sb.textContent = `${s}×`;
      sb.setAttribute('aria-pressed', String(this.speed === s));
      sb.addEventListener('click', () => {
        this.callbacks.onSetSpeed(s);
      });
      this.speedButtons.set(s, sb);
      speedSeg.append(sb);
    }
    speedField.append(speedLabel, speedSeg);

    // Seed + Grid Size
    const seedField = document.createElement('div');
    seedField.className = 'tb-field';
    const seedLabel = document.createElement('label');
    seedLabel.className = 'tb-field-label';
    seedLabel.htmlFor = 'tb-field-seed';
    seedLabel.textContent = 'Tohum (Seed)';
    const seedWrap = document.createElement('div');
    seedWrap.className = 'tb-row';
    const seedInput = document.createElement('input');
    seedInput.id = 'tb-field-seed';
    seedInput.type = 'number';
    seedInput.className = 'tb-input tb-mono';
    seedInput.style.flex = '1 1 80px';
    seedInput.value = String(this.draft.seed);
    seedInput.addEventListener('input', () => {
      const parsed = Number.parseInt(seedInput.value, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        this.draft.seed = parsed;
      }
    });
    const copySeedBtn = this.makeIconBtn('copy', 'Tohumu kopyala', () => {
      const seedValue = seedInput.value.trim() || String(this.draft.seed);
      this.copySeedToClipboard(seedValue, copySeedBtn);
    });
    const diceBtn = this.makeIconBtn('dice', 'Rastgele tohum', () => {
      this.draft.seed = ((this.draft.seed * 1664525 + 1013904223) >>> 0) % 90000000 + 10000000;
      seedInput.value = String(this.draft.seed);
    });
    seedWrap.append(seedInput, copySeedBtn, diceBtn);
    seedField.append(seedLabel, seedWrap);

    const gridField = document.createElement('div');
    gridField.className = 'tb-field';
    const gridLabel = document.createElement('label');
    gridLabel.className = 'tb-field-label';
    gridLabel.htmlFor = 'tb-field-grid';
    gridLabel.textContent = 'Izgara Boyutu';
    const gridSelect = document.createElement('select');
    gridSelect.id = 'tb-field-grid';
    gridSelect.className = 'tb-select';
    for (const g of [24, 32, 40, 48] as const) {
      const opt = document.createElement('option');
      opt.value = String(g);
      opt.textContent = `${g}×${g}`;
      gridSelect.append(opt);
    }
    gridSelect.value = String(this.draft.rules.gridSize);
    gridSelect.addEventListener('change', () => {
      this.draft.rules.gridSize = Number.parseInt(gridSelect.value, 10) as GridSize;
    });
    gridField.append(gridLabel, gridSelect);

    // Domination % + Max Duration
    const row2 = document.createElement('div');
    row2.className = 'tb-grid-2';
    row2.append(
      this.makeNumberField('Hakimiyet % (70-100)', this.draft.rules.dominationPct, 70, 100, (v) => {
        this.draft.rules.dominationPct = v;
      }),
      this.makeNumberField('Süre Sınırı (sn)', this.draft.rules.maxDurationSec, 20, 180, (v) => {
        this.draft.rules.maxDurationSec = v;
      })
    );

    // JSON Import / Export
    const jsonRow = document.createElement('div');
    jsonRow.className = 'tb-row';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'tb-btn';
    copyBtn.append(createIcon('copy', 14), document.createTextNode('JSON Kopyala'));
    copyBtn.addEventListener('click', () => {
      const json = exportScenarioJson(this.draft);
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard
          .writeText(json)
          .then(() => {
            this.statusNotice = { kind: 'status', text: 'Senaryo JSON panoya kopyalandı.' };
            this.syncState();
          })
          .catch(() => {
            this.statusNotice = {
              kind: 'error',
              text: 'Pano erişimi engellendi; "JSON İndir" kullanabilirsin.'
            };
            this.syncState();
          });
      } else {
        this.statusNotice = {
          kind: 'error',
          text: 'Pano erişimi desteklenmiyor; "JSON İndir" kullanabilirsin.'
        };
        this.syncState();
      }
    });

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'tb-btn';
    downloadBtn.append(createIcon('download', 14), document.createTextNode('JSON İndir'));
    downloadBtn.addEventListener('click', () => {
      const blob = new Blob([exportScenarioJson(this.draft)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.draft.id || 'territory-battle'}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    const importLabel = document.createElement('label');
    importLabel.className = 'tb-file-label';
    importLabel.append(createIcon('upload', 14), document.createTextNode('JSON Yükle'));
    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = '.json,application/json';
    importInput.addEventListener('change', () => {
      const file = importInput.files?.[0];
      if (!file) {
        return;
      }
      void file.text().then((text) => {
        const res = parseScenarioJson(text);
        if (!res.ok) {
          this.statusNotice = { kind: 'error', text: res.error };
          this.syncState();
          return;
        }
        this.statusNotice = { kind: 'status', text: `"${res.scenario.name}" içe aktarıldı.` };
        this.callbacks.onSaveCustomScenario(res.scenario);
      });
    });
    importLabel.append(importInput);

    const seedLockBtn = this.makeToggleBtn('Tohumu Sabitle', this.seedLocked, (next) => {
      this.callbacks.onToggleSeedLock(next);
    });

    jsonRow.append(copyBtn, downloadBtn, importLabel);
    advBody.append(speedField, seedField, seedLockBtn, gridField, row2, jsonRow);
    adv.append(summary, advBody);
    this.drawerBodyEl.append(adv);
  }

  private makeNumberField(
    labelText: string,
    initialValue: number,
    min: number,
    max: number,
    onChange: (val: number) => void
  ): HTMLDivElement {
    this.fieldIdCounter += 1;
    const fieldId = `tb-num-${this.fieldIdCounter}`;
    const field = document.createElement('div');
    field.className = 'tb-field';
    const label = document.createElement('label');
    label.className = 'tb-field-label';
    label.htmlFor = fieldId;
    label.textContent = labelText;
    const input = document.createElement('input');
    input.id = fieldId;
    input.type = 'number';
    input.className = 'tb-input tb-mono';
    input.min = String(min);
    input.max = String(max);
    input.value = String(initialValue);
    input.addEventListener('input', () => {
      const parsed = Number.parseInt(input.value, 10);
      if (Number.isFinite(parsed)) {
        onChange(Math.max(min, Math.min(max, parsed)));
      }
    });
    field.append(label, input);
    return field;
  }

  private makeToggleBtn(
    label: string,
    active: boolean,
    onToggle: (next: boolean) => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tb-btn';
    btn.textContent = active ? `${label}: Açık` : `${label}: Kapalı`;
    btn.setAttribute('aria-pressed', String(active));
    btn.addEventListener('click', () => onToggle(!active));
    return btn;
  }

  private syncState(): void {
    this.pauseBtn.innerHTML = '';
    this.pauseBtn.append(createIcon(this.paused ? 'play' : 'pause', 16));
    this.pauseBtn.setAttribute('aria-label', this.paused ? 'Devam Et' : 'Duraklat');
    this.pauseBtn.setAttribute('aria-pressed', String(this.paused));

    const resetLabel = this.seedLocked ? 'Aynı Tohumla Sıfırla (R)' : 'Yeni Maç / Sıfırla (R)';
    this.resetBtn.title = resetLabel;
    this.resetBtn.setAttribute('aria-label', resetLabel);

    this.muteBtn.innerHTML = '';
    this.muteBtn.append(createIcon(this.muted ? 'volumeOff' : 'volumeOn', 16));
    this.muteBtn.setAttribute('aria-pressed', String(this.muted));

    this.speedBtn.textContent = `${this.speed}×`;
    this.speedBtn.setAttribute('aria-pressed', String(this.speed !== 1));
    this.speedBtn.classList.toggle('is-active', this.speed !== 1);

    this.cleanStageBtn.setAttribute('aria-pressed', String(this.cleanStage));
    this.dockEl.classList.toggle('is-hidden', this.cleanStage);
    this.restoreBtn.hidden = !this.cleanStage;

    this.deckBtn.setAttribute('aria-pressed', String(this.drawerOpen));
    this.deckBtn.classList.toggle('is-active', this.drawerOpen);

    for (const [tabId, btn] of this.tabButtons.entries()) {
      btn.setAttribute('aria-selected', String(this.activeTab === tabId));
    }

    for (const [spd, btn] of this.speedButtons.entries()) {
      btn.setAttribute('aria-pressed', String(this.speed === spd));
    }

    if (this.statusNotice) {
      this.feedbackEl.hidden = false;
      this.feedbackEl.className =
        this.statusNotice.kind === 'error' ? 'tb-alert' : 'tb-status-msg';
      this.feedbackEl.setAttribute(
        'role',
        this.statusNotice.kind === 'error' ? 'alert' : 'status'
      );
      this.feedbackEl.textContent = this.statusNotice.text;
    } else {
      this.feedbackEl.hidden = true;
      this.feedbackEl.textContent = '';
    }

    const customDraft = this.isCustomDraft();
    this.primaryBtn.textContent = customDraft ? 'Kaydet & Uygula' : 'Uygula';
    this.secondarySaveBtn.hidden = customDraft;
    this.deleteBtn.hidden = !this.isSavedCustomId(this.draft.id);
  }
}
