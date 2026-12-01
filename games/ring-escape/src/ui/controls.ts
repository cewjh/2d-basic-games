import type {
  CustomAudioTrackConfig,
  NoteTimbre,
  StoredAudioTrackMeta
} from '@games/audio';
import type { HpDisplayMode } from '@games/core';
import { AudioStudioPanel, type AudioStudioNotice } from './audioStudio';
import { MELODIES, MELODY_IDS, TIMBRE_LABELS } from '../audio/melodies';
import { createProceduralEmblemDataUrl } from '../render/assets';
import { THEME_PALETTES } from '../render/themes';
import {
  cloneScenario,
  DEFAULT_BALL_RADIUS,
  DEFAULT_DURATION_SEC,
  DEFAULT_GRAVITY,
  DEFAULT_MAX_BALLS,
  DEFAULT_MAX_SPEED,
  DEFAULT_RESTITUTION,
  DEFAULT_RING_THICKNESS,
  DEFAULT_SHRINK_RATE,
  GAME_MODE_LIMITS,
  MAX_BALL_RADIUS,
  MAX_DURATION_SEC,
  MAX_GAP_DEG,
  MAX_GRAVITY,
  MAX_MAX_BALLS,
  MAX_MAX_SPEED,
  MAX_RESTITUTION,
  MAX_RING_COUNT,
  MAX_RING_THICKNESS,
  MAX_ROTATION_DEG,
  MAX_SHRINK_RATE,
  MIN_BALL_RADIUS,
  MIN_DURATION_SEC,
  MIN_GAP_DEG,
  MIN_GRAVITY,
  MIN_MAX_BALLS,
  MIN_MAX_SPEED,
  MIN_RESTITUTION,
  MIN_RING_COUNT,
  MIN_RING_THICKNESS,
  MIN_ROTATION_DEG,
  MIN_SHRINK_RATE,
  normalizeScenario,
  RACER_PALETTE,
  type BounceRule,
  type GameMode,
  type MelodyId,
  type RacerConfig,
  type RotationPattern,
  type ScenarioConfig,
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
  | 'chevronDown';

type DrawerTab = 'balls' | 'rings';

const MODE_LABELS: Record<GameMode, string> = {
  escape: 'Kaçış',
  race: 'Yarış',
  elimination: 'Eleme'
};

const BOUNCE_RULE_LABELS: Record<BounceRule, string> = {
  classic: 'Klasik',
  grow: 'Büyüyen',
  turbo: 'Turbo',
  split: 'Çoğalan'
};

const PATTERN_LABELS: Record<RotationPattern, string> = {
  alternating: 'Zıt Yön',
  same: 'Aynı Yön',
  accelerating: 'Hızlanan'
};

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
    chevronDown: ['M6 9l6 6 6-6']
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
  onLiveVisualUpdate: (racers: RacerConfig[], themeId: ThemeId) => void;
  onLiveAudioUpdate?: (melodyId: MelodyId, timbre: NoteTimbre) => void;
  onSaveCustomScenario: (scenario: ScenarioConfig) => void;
  onDeleteCustomScenario: (scenarioId: string) => void;
  onSelectCustomAudio?: (trackId: string | undefined) => void;
  onUploadCustomAudio?: (file: File) => void;
  onUpdateCustomAudioConfig?: (trackId: string, config: CustomAudioTrackConfig) => void;
  onPreviewCustomAudio?: (trackId: string) => void;
  onDeleteCustomAudio?: (trackId: string) => void;
}

export class RingEscapeControls {
  private readonly root: HTMLElement;
  private readonly presets: readonly ScenarioConfig[];
  private customScenarios: readonly ScenarioConfig[];
  private readonly callbacks: ControlsCallbacks;
  private draft: ScenarioConfig;
  private activeTab: DrawerTab = 'balls';
  private expandedRacerId: string | null = null;
  private advancedOpen = false;
  private paused = false;
  private muted = false;
  private speed = 1;
  private seedLocked = false;
  private drawerOpen = false;
  private draftCounter = 1;
  private racerCounter = 1;
  private statusNotice: { kind: 'status' | 'error'; text: string } | null = null;
  private seedCopyTimer: number | null = null;
  private readonly objectUrls = new Map<string, string>();
  private readonly keydownHandler: (e: KeyboardEvent) => void;

  private scenarioSelect!: HTMLSelectElement;
  private pauseBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private deckBtn!: HTMLButtonElement;
  private drawerEl!: HTMLDivElement;
  private tabButtons = new Map<DrawerTab, HTMLButtonElement>();
  private speedButtons = new Map<number, HTMLButtonElement>();
  private drawerBodyEl!: HTMLDivElement;
  private feedbackEl!: HTMLDivElement;
  private primaryBtn!: HTMLButtonElement;
  private secondarySaveBtn!: HTMLButtonElement;
  private deleteBtn!: HTMLButtonElement;
  private readonly audioStudio: AudioStudioPanel;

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

    this.audioStudio = new AudioStudioPanel({
      onSelectTrack: (trackId) => {
        this.draft.customAudioId = trackId;
        this.callbacks.onSelectCustomAudio?.(trackId);
      },
      onUploadFile: (file) => {
        this.callbacks.onUploadCustomAudio?.(file);
      },
      onUpdateConfig: (trackId, config) => {
        this.callbacks.onUpdateCustomAudioConfig?.(trackId, config);
      },
      onPreviewTrack: (trackId) => {
        this.callbacks.onPreviewCustomAudio?.(trackId);
      },
      onDeleteTrack: (trackId) => {
        this.callbacks.onDeleteCustomAudio?.(trackId);
      }
    });
    this.audioStudio.setSelectedTrackId(this.draft.customAudioId);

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
    this.expandedRacerId = null;
    this.audioStudio.setSelectedTrackId(this.draft.customAudioId);
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  setAudioTracks(tracks: readonly StoredAudioTrackMeta[], selectedTrackId?: string): void {
    if (selectedTrackId !== undefined) {
      this.draft.customAudioId = selectedTrackId || undefined;
    }
    this.audioStudio.setTracks(tracks, selectedTrackId ?? this.draft.customAudioId);
  }

  setAudioBusy(busy: boolean, statusText = ''): void {
    this.audioStudio.setBusy(busy, statusText);
  }

  setAudioNotice(notice: AudioStudioNotice | null): void {
    this.audioStudio.setNotice(notice);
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
    if (this.drawerOpen) {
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
    this.audioStudio.dispose();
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
      Boolean(this.draft.isCustom) ||
      this.isSavedCustomId(this.draft.id) ||
      !this.isPresetId(this.draft.id)
    );
  }

  private renderShell(): void {
    this.root.innerHTML = '';

    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 're-drawer';
    this.drawerEl.setAttribute('role', 'dialog');
    this.drawerEl.setAttribute('aria-label', 'Halka ve Top Ayarları');

    const drawerHead = document.createElement('div');
    drawerHead.className = 're-drawer-head';
    const title = document.createElement('h2');
    title.className = 're-drawer-title';
    title.textContent = 'Arena Stüdyosu';
    const closeBtn = this.makeIconBtn('close', 'Kapat', () => this.toggleDrawer(false));
    drawerHead.append(title, closeBtn);

    const tabBar = document.createElement('div');
    tabBar.className = 're-tabs';
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'Ayar sekmeleri');

    const tabs: Array<{ id: DrawerTab; label: string }> = [
      { id: 'balls', label: 'Toplar & Mod' },
      { id: 'rings', label: 'Halkalar & Fizik' }
    ];
    for (const tabDef of tabs) {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = 're-tab';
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
    this.drawerBodyEl.className = 're-drawer-body';

    const footer = document.createElement('div');
    footer.className = 're-drawer-foot';

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.hidden = true;

    const footActions = document.createElement('div');
    footActions.className = 're-row';

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 're-btn is-primary';
    this.primaryBtn.style.flex = '1 1 140px';
    this.primaryBtn.addEventListener('click', () => {
      const isCustom = this.isCustomDraft();
      const check = normalizeScenario({
        ...this.draft,
        isCustom: isCustom ? true : this.draft.isCustom
      });
      if (!check.ok) {
        this.statusNotice = { kind: 'error', text: check.error };
        this.syncState();
        return;
      }
      this.statusNotice = null;
      if (isCustom) {
        this.callbacks.onSaveCustomScenario(check.scenario);
      } else {
        this.callbacks.onApplyScenario(check.scenario);
      }
      this.toggleDrawer(false);
    });

    this.secondarySaveBtn = document.createElement('button');
    this.secondarySaveBtn.type = 'button';
    this.secondarySaveBtn.className = 're-btn';
    this.secondarySaveBtn.textContent = 'Özel Kaydet';
    this.secondarySaveBtn.addEventListener('click', () => {
      const check = normalizeScenario({ ...this.draft, isCustom: true });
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
    this.deleteBtn.className = 're-btn is-icon';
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
    const dock = document.createElement('div');
    dock.className = 're-dock';

    this.scenarioSelect = document.createElement('select');
    this.scenarioSelect.className = 're-select re-scenario-select';
    this.scenarioSelect.setAttribute('aria-label', 'Senaryo seç');
    this.scenarioSelect.addEventListener('change', () => {
      if (this.scenarioSelect.value === '__draft__') {
        return;
      }
      this.statusNotice = null;
      this.callbacks.onSelectScenario(this.scenarioSelect.value);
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

    this.deckBtn = document.createElement('button');
    this.deckBtn.type = 'button';
    this.deckBtn.className = 're-btn';
    this.deckBtn.append(createIcon('sliders', 15), document.createTextNode('Ayarlar'));
    this.deckBtn.addEventListener('click', () => this.toggleDrawer());

    dock.append(this.scenarioSelect, this.pauseBtn, this.resetBtn, this.muteBtn, this.deckBtn);
    this.root.append(this.drawerEl, dock);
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
      customGroup.label = 'Özel Senaryolar';
      for (const custom of this.customScenarios) {
        const opt = document.createElement('option');
        opt.value = custom.id;
        opt.textContent = custom.name;
        customGroup.append(opt);
      }
      this.scenarioSelect.append(customGroup);
    }

    const exists = this.isPresetId(this.draft.id) || this.isSavedCustomId(this.draft.id);
    if (!exists) {
      const draftOpt = document.createElement('option');
      draftOpt.value = '__draft__';
      draftOpt.textContent = `${this.draft.name} (Taslak)`;
      this.scenarioSelect.append(draftOpt);
      this.scenarioSelect.value = '__draft__';
    } else {
      this.scenarioSelect.value = this.draft.id;
    }
  }

  private renderActiveTab(): void {
    this.drawerBodyEl.innerHTML = '';
    this.speedButtons.clear();
    if (this.activeTab === 'balls') {
      this.renderBallsAndModeTab();
    } else {
      this.renderRingsAndPhysicsTab();
    }
  }

  private clampRacersToMode(mode: GameMode): void {
    const limits = GAME_MODE_LIMITS[mode];
    if (this.draft.racers.length > limits.maxRacers) {
      this.draft.racers = this.draft.racers.slice(0, limits.maxRacers);
    }
    while (this.draft.racers.length < limits.minRacers) {
      this.pushDefaultRacer();
    }
  }

  private pushDefaultRacer(): void {
    const existingIds = new Set(this.draft.racers.map((r) => r.id));
    let id = `r${this.racerCounter}`;
    while (existingIds.has(id)) {
      this.racerCounter += 1;
      id = `r${this.racerCounter}`;
    }
    this.racerCounter += 1;
    const idx = this.draft.racers.length;
    this.draft.racers.push({
      id,
      label: `Top ${idx + 1}`,
      color: RACER_PALETTE[idx % RACER_PALETTE.length]!,
      radius: DEFAULT_BALL_RADIUS,
      hpDisplay: 'center'
    });
  }

  private renderBallsAndModeTab(): void {
    // 1. Oyun Modu (Kaçış / Yarış / Eleme)
    const modeSec = document.createElement('div');
    modeSec.className = 're-section';
    const modeLbl = document.createElement('div');
    modeLbl.className = 're-label';
    modeLbl.textContent = 'Oyun Modu';

    const modeSeg = document.createElement('div');
    modeSeg.className = 're-seg';
    for (const mode of ['escape', 'race', 'elimination'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 're-btn';
      btn.textContent = MODE_LABELS[mode];
      btn.setAttribute('aria-pressed', String(this.draft.mode === mode));
      btn.addEventListener('click', () => {
        this.draft.mode = mode;
        this.clampRacersToMode(mode);
        if (mode === 'elimination' && this.draft.rules.ringCount > 4) {
          this.draft.rules.ringCount = 2;
        }
        this.renderActiveTab();
        this.syncState();
      });
      modeSeg.append(btn);
    }
    modeSec.append(modeLbl, modeSeg);

    // 2. Çarpışma Kuralı (Klasik / Büyüyen / Turbo / Çoğalan)
    const ruleSec = document.createElement('div');
    ruleSec.className = 're-section';
    const ruleLbl = document.createElement('div');
    ruleLbl.className = 're-label';
    ruleLbl.textContent = 'Çarpışma Kuralı';

    const ruleSeg = document.createElement('div');
    ruleSeg.className = 're-seg-4';
    for (const rule of ['classic', 'grow', 'turbo', 'split'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 're-btn';
      btn.textContent = BOUNCE_RULE_LABELS[rule];
      btn.setAttribute('aria-pressed', String(this.draft.bounceRule === rule));
      btn.addEventListener('click', () => {
        this.draft.bounceRule = rule;
        this.renderActiveTab();
        this.syncState();
      });
      ruleSeg.append(btn);
    }
    ruleSec.append(ruleLbl, ruleSeg);

    // 3. Melodi, Tını, Tema
    const audioThemeGrid = document.createElement('div');
    audioThemeGrid.className = 're-grid-3';

    const melodyField = this.makeSelectField(
      'Melodi',
      MELODY_IDS.map((id) => ({ value: id, label: MELODIES[id].label })),
      this.draft.melodyId,
      (val) => {
        this.draft.melodyId = val as MelodyId;
        this.callbacks.onLiveAudioUpdate?.(this.draft.melodyId, this.draft.timbre);
      }
    );

    const timbreField = this.makeSelectField(
      'Tını',
      (['marimba', 'bell', 'synth'] as const).map((t) => ({
        value: t,
        label: TIMBRE_LABELS[t]
      })),
      this.draft.timbre,
      (val) => {
        this.draft.timbre = val as NoteTimbre;
        this.callbacks.onLiveAudioUpdate?.(this.draft.melodyId, this.draft.timbre);
      }
    );

    const themeField = this.makeSelectField(
      'Tema',
      (Object.keys(THEME_PALETTES) as ThemeId[]).map((id) => ({
        value: id,
        label: THEME_PALETTES[id].label
      })),
      this.draft.themeId,
      (val) => {
        this.draft.themeId = val as ThemeId;
        this.callbacks.onLiveVisualUpdate(
          this.draft.racers.map((r) => ({ ...r })),
          this.draft.themeId
        );
      }
    );

    audioThemeGrid.append(melodyField, timbreField, themeField);

    // 4. Toplar Roster
    const limits = GAME_MODE_LIMITS[this.draft.mode];
    const rosterSec = document.createElement('div');
    rosterSec.className = 're-section';

    const rosterHeader = document.createElement('div');
    rosterHeader.className = 're-label';
    const countLabel = document.createElement('span');
    countLabel.textContent = `Toplar (${this.draft.racers.length} / ${limits.maxRacers})`;

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 're-btn';
    addBtn.disabled = this.draft.racers.length >= limits.maxRacers;
    addBtn.append(createIcon('plus', 14), document.createTextNode('Top Ekle'));
    addBtn.addEventListener('click', () => {
      if (this.draft.racers.length >= limits.maxRacers) {
        return;
      }
      this.pushDefaultRacer();
      this.statusNotice = null;
      this.renderActiveTab();
      this.syncState();
    });
    rosterHeader.append(countLabel, addBtn);

    const listEl = document.createElement('div');
    listEl.className = 're-racer-list';

    this.draft.racers.forEach((racer, idx) => {
      const isExpanded = this.expandedRacerId === racer.id;
      const card = document.createElement('div');
      card.className = 're-racer-card';

      const row = document.createElement('div');
      row.className = 're-racer-row';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.className = 're-color';
      colorInput.value = racer.color;
      colorInput.setAttribute('aria-label', `${racer.label} rengi`);
      colorInput.addEventListener('input', () => {
        racer.color = colorInput.value.toUpperCase();
        this.callbacks.onLiveVisualUpdate(
          this.draft.racers.map((r) => ({ ...r })),
          this.draft.themeId
        );
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 're-input';
      nameInput.value = racer.label;
      nameInput.maxLength = 18;
      nameInput.setAttribute('aria-label', `${racer.label} adı`);
      nameInput.addEventListener('input', () => {
        racer.label = nameInput.value.slice(0, 18) || racer.id;
        this.callbacks.onLiveVisualUpdate(
          this.draft.racers.map((r) => ({ ...r })),
          this.draft.themeId
        );
      });

      const sizePill = document.createElement('span');
      sizePill.className = 're-pill-count';
      sizePill.textContent = `${racer.radius ?? DEFAULT_BALL_RADIUS} px`;

      const detailBtn = this.makeIconBtn('chevronDown', `${racer.label} detay`, () => {
        this.expandedRacerId = isExpanded ? null : racer.id;
        this.renderActiveTab();
      });
      detailBtn.setAttribute('aria-expanded', String(isExpanded));
      detailBtn.setAttribute('aria-pressed', String(isExpanded));

      const removeBtn = this.makeIconBtn('trash', `${racer.label} sil`, () => {
        if (this.draft.racers.length <= limits.minRacers) {
          return;
        }
        const prevUrl = this.objectUrls.get(racer.id);
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl);
          this.objectUrls.delete(racer.id);
        }
        if (this.expandedRacerId === racer.id) {
          this.expandedRacerId = null;
        }
        this.draft.racers.splice(idx, 1);
        this.renderActiveTab();
        this.syncState();
      });
      removeBtn.disabled = this.draft.racers.length <= limits.minRacers;

      row.append(colorInput, nameInput, sizePill, detailBtn, removeBtn);
      card.append(row);

      if (isExpanded) {
        card.append(this.buildRacerDetail(racer, sizePill));
      }

      listEl.append(card);
    });

    rosterSec.append(rosterHeader, listEl);
    this.drawerBodyEl.append(modeSec, ruleSec, audioThemeGrid, this.audioStudio.element, rosterSec);
    if (this.drawerOpen) {
      requestAnimationFrame(() => this.audioStudio.redrawWaveform());
    }
  }

  private buildRacerDetail(racer: RacerConfig, sizePill: HTMLElement): HTMLDivElement {
    const detail = document.createElement('div');
    detail.className = 're-racer-detail';

    const grid = document.createElement('div');
    grid.className = 're-grid-2';

    const radiusField = this.makeNumberField(
      'Boyut (px)',
      racer.radius ?? DEFAULT_BALL_RADIUS,
      MIN_BALL_RADIUS,
      MAX_BALL_RADIUS,
      1,
      (val) => {
        racer.radius = Math.round(val);
        sizePill.textContent = `${racer.radius} px`;
      }
    );

    const displayField = this.makeSelectField(
      'Sayaç Görünümü',
      [
        { value: '', label: 'Oto' },
        { value: 'center', label: 'Orta' },
        { value: 'badge', label: 'Rozet' },
        { value: 'ring', label: 'Halka' }
      ],
      racer.hpDisplay ?? '',
      (val) => {
        racer.hpDisplay = val === '' ? undefined : (val as HpDisplayMode);
        this.callbacks.onLiveVisualUpdate(
          this.draft.racers.map((r) => ({ ...r })),
          this.draft.themeId
        );
      }
    );

    grid.append(radiusField, displayField);

    const avatarRow = document.createElement('div');
    avatarRow.className = 're-row';

    const fileLabel = document.createElement('label');
    fileLabel.className = 're-file-label';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) {
        return;
      }
      const prevUrl = this.objectUrls.get(racer.id);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
      }
      const nextUrl = URL.createObjectURL(file);
      this.objectUrls.set(racer.id, nextUrl);
      racer.avatarUrl = nextUrl;
      this.callbacks.onLiveVisualUpdate(
        this.draft.racers.map((r) => ({ ...r })),
        this.draft.themeId
      );
    });
    fileLabel.append(
      createIcon('upload', 14),
      document.createTextNode('Avatar Yükle'),
      fileInput
    );

    const emblemBtn = document.createElement('button');
    emblemBtn.type = 'button';
    emblemBtn.className = 're-btn';
    emblemBtn.append(createIcon('spark', 14), document.createTextNode('Örnek Amblem'));
    emblemBtn.addEventListener('click', () => {
      const prevUrl = this.objectUrls.get(racer.id);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        this.objectUrls.delete(racer.id);
      }
      racer.avatarUrl = createProceduralEmblemDataUrl(racer.label, racer.color);
      this.callbacks.onLiveVisualUpdate(
        this.draft.racers.map((r) => ({ ...r })),
        this.draft.themeId
      );
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 're-btn';
    clearBtn.textContent = 'Temizle';
    clearBtn.addEventListener('click', () => {
      const prevUrl = this.objectUrls.get(racer.id);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        this.objectUrls.delete(racer.id);
      }
      racer.avatarUrl = undefined;
      fileInput.value = '';
      this.callbacks.onLiveVisualUpdate(
        this.draft.racers.map((r) => ({ ...r })),
        this.draft.themeId
      );
    });

    avatarRow.append(fileLabel, emblemBtn, clearBtn);
    detail.append(grid, avatarRow);
    return detail;
  }

  private renderRingsAndPhysicsTab(): void {
    // 1. Senaryo Adı + Yeni / Kopyala
    const identitySec = document.createElement('div');
    identitySec.className = 're-section';
    const identityLbl = document.createElement('div');
    identityLbl.className = 're-label';
    identityLbl.textContent = 'Senaryo Adı';

    const nameRow = document.createElement('div');
    nameRow.className = 're-row';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 're-input';
    nameInput.style.flex = '1 1 120px';
    nameInput.maxLength = 40;
    nameInput.value = this.draft.name;
    nameInput.setAttribute('aria-label', 'Senaryo adı');
    nameInput.addEventListener('input', () => {
      this.draft.name = nameInput.value.slice(0, 40) || 'Özel Senaryo';
      if (!this.isPresetId(this.draft.id)) {
        this.draft.isCustom = true;
      }
      this.renderScenarioOptions();
    });

    const newBtn = document.createElement('button');
    newBtn.type = 'button';
    newBtn.className = 're-btn';
    newBtn.append(createIcon('plus', 14), document.createTextNode('Yeni'));
    newBtn.addEventListener('click', () => this.createFreshCustomDraft());

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 're-btn';
    copyBtn.append(createIcon('copy', 14), document.createTextNode('Kopyala'));
    copyBtn.addEventListener('click', () => this.duplicateCurrentAsCustom());

    nameRow.append(nameInput, newBtn, copyBtn);
    identitySec.append(identityLbl, nameRow);

    // 2. Halka Parametreleri
    const ringsGrid = document.createElement('div');
    ringsGrid.className = 're-grid-2';
    ringsGrid.append(
      this.makeNumberField(
        'Halka Sayısı',
        this.draft.rules.ringCount,
        MIN_RING_COUNT,
        MAX_RING_COUNT,
        1,
        (val) => {
          this.draft.rules.ringCount = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Boşluk Açısı (°)',
        this.draft.rules.gapAngleDeg,
        MIN_GAP_DEG,
        MAX_GAP_DEG,
        2,
        (val) => {
          this.draft.rules.gapAngleDeg = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Dönüş Hızı (°/sn)',
        this.draft.rules.rotationSpeedDeg,
        MIN_ROTATION_DEG,
        MAX_ROTATION_DEG,
        4,
        (val) => {
          this.draft.rules.rotationSpeedDeg = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Kalınlık (px)',
        this.draft.rules.ringThickness,
        MIN_RING_THICKNESS,
        MAX_RING_THICKNESS,
        1,
        (val) => {
          this.draft.rules.ringThickness = Math.round(val);
        }
      )
    );

    // 3. Dönüş Deseni
    const patternSec = document.createElement('div');
    patternSec.className = 're-section';
    const patternLbl = document.createElement('div');
    patternLbl.className = 're-label';
    patternLbl.textContent = 'Dönüş Deseni';

    const patternSeg = document.createElement('div');
    patternSeg.className = 're-seg';
    for (const pattern of ['alternating', 'same', 'accelerating'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 're-btn';
      btn.textContent = PATTERN_LABELS[pattern];
      btn.setAttribute('aria-pressed', String(this.draft.rules.rotationPattern === pattern));
      btn.addEventListener('click', () => {
        this.draft.rules.rotationPattern = pattern;
        this.renderActiveTab();
      });
      patternSeg.append(btn);
    }
    patternSec.append(patternLbl, patternSeg);

    // 4. Fizik & Kurallar
    const physGrid = document.createElement('div');
    physGrid.className = 're-grid-2';
    physGrid.append(
      this.makeNumberField(
        'Yerçekimi',
        this.draft.rules.gravity,
        MIN_GRAVITY,
        MAX_GRAVITY,
        20,
        (val) => {
          this.draft.rules.gravity = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Sekme Katsayısı',
        this.draft.rules.restitution,
        MIN_RESTITUTION,
        MAX_RESTITUTION,
        0.02,
        (val) => {
          this.draft.rules.restitution = Number(val.toFixed(2));
        }
      )
    );

    const toggleRow = document.createElement('div');
    toggleRow.className = 're-toggle-row';
    toggleRow.append(
      this.makeToggleBtn('Daralan', this.draft.rules.shrinkRings, (next) => {
        this.draft.rules.shrinkRings = next;
      }),
      this.makeToggleBtn('Çift Boşluk', this.draft.rules.oppositeGap, (next) => {
        this.draft.rules.oppositeGap = next;
      }),
      this.makeToggleBtn('Top Çarpışması', this.draft.rules.ballCollisions, (next) => {
        this.draft.rules.ballCollisions = next;
      })
    );

    // Simülasyon Hızı
    const speedSec = document.createElement('div');
    speedSec.className = 're-section';
    const speedLbl = document.createElement('div');
    speedLbl.className = 're-label';
    speedLbl.textContent = 'Oynatma Hızı';
    const speedSeg = document.createElement('div');
    speedSeg.className = 're-seg';
    for (const rate of [0.5, 1, 2]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 're-btn re-mono';
      btn.textContent = `${rate}×`;
      btn.setAttribute('aria-pressed', String(this.speed === rate));
      btn.addEventListener('click', () => {
        this.callbacks.onSetSpeed(rate);
      });
      this.speedButtons.set(rate, btn);
      speedSeg.append(btn);
    }
    speedSec.append(speedLbl, speedSeg);

    // 5. Gelişmiş Ayarlar
    const advanced = document.createElement('details');
    advanced.className = 're-advanced';
    advanced.open = this.advancedOpen;
    advanced.addEventListener('toggle', () => {
      this.advancedOpen = advanced.open;
    });

    const summary = document.createElement('summary');
    summary.append(document.createTextNode('Gelişmiş Ayarlar'), createIcon('chevronDown', 14));

    const advBody = document.createElement('div');
    advBody.className = 're-advanced-body';

    const seedRow = document.createElement('div');
    seedRow.className = 're-row';
    const seedInput = document.createElement('input');
    seedInput.type = 'number';
    seedInput.className = 're-input re-mono';
    seedInput.style.flex = '1 1 100px';
    seedInput.value = String(this.draft.seed);
    seedInput.setAttribute('aria-label', 'Seed');
    seedInput.addEventListener('change', () => {
      const val = Number(seedInput.value);
      if (Number.isFinite(val)) {
        this.draft.seed = (Math.floor(Math.abs(val)) >>> 0) || 1;
        seedInput.value = String(this.draft.seed);
      }
    });

    const copySeedBtn = this.makeIconBtn('copy', 'Tohumu kopyala', () => {
      const seedValue = seedInput.value.trim() || String(this.draft.seed);
      this.copySeedToClipboard(seedValue, copySeedBtn);
    });

    const randomSeedBtn = this.makeIconBtn('dice', 'Rastgele Seed', () => {
      this.draft.seed = ((this.draft.seed * 1664525 + 1013904223) >>> 0) || 1;
      seedInput.value = String(this.draft.seed);
    });
    seedRow.append(seedInput, copySeedBtn, randomSeedBtn);

    const advGrid = document.createElement('div');
    advGrid.className = 're-grid-2';
    advGrid.append(
      this.makeNumberField(
        'Daralma Hızı (px/sn)',
        this.draft.rules.shrinkRatePxPerSec,
        MIN_SHRINK_RATE,
        MAX_SHRINK_RATE,
        1,
        (val) => {
          this.draft.rules.shrinkRatePxPerSec = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Maks. Top',
        this.draft.rules.maxBalls,
        MIN_MAX_BALLS,
        MAX_MAX_BALLS,
        2,
        (val) => {
          this.draft.rules.maxBalls = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Maks. Hız (px/sn)',
        this.draft.rules.maxBallSpeed,
        MIN_MAX_SPEED,
        MAX_MAX_SPEED,
        50,
        (val) => {
          this.draft.rules.maxBallSpeed = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Süre Limiti (sn)',
        this.draft.rules.maxDurationSec,
        MIN_DURATION_SEC,
        MAX_DURATION_SEC,
        5,
        (val) => {
          this.draft.rules.maxDurationSec = Math.round(val);
        }
      )
    );

    const jsonRow = document.createElement('div');
    jsonRow.className = 're-row';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 're-btn';
    exportBtn.append(createIcon('download', 14), document.createTextNode('JSON İndir'));
    exportBtn.addEventListener('click', () => this.downloadDraftJson());

    const copyJsonBtn = document.createElement('button');
    copyJsonBtn.type = 'button';
    copyJsonBtn.className = 're-btn';
    copyJsonBtn.append(createIcon('copy', 14), document.createTextNode('Kopyala'));
    copyJsonBtn.addEventListener('click', () => {
      const json = exportScenarioJson(this.draft);
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard.writeText(json);
      }
      this.statusNotice = { kind: 'status', text: 'Senaryo JSON panoya kopyalandı.' };
      this.syncState();
    });

    const importLabel = document.createElement('label');
    importLabel.className = 're-file-label';
    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = 'application/json,.json';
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
        this.draft = res.scenario;
        this.expandedRacerId = null;
        this.statusNotice = { kind: 'status', text: `"${res.scenario.name}" yüklendi.` };
        this.renderScenarioOptions();
        this.renderActiveTab();
        this.syncState();
      });
      importInput.value = '';
    });
    importLabel.append(
      createIcon('upload', 14),
      document.createTextNode('JSON Yükle'),
      importInput
    );

    const seedLockBtn = document.createElement('button');
    seedLockBtn.type = 'button';
    seedLockBtn.className = 're-btn';
    seedLockBtn.style.width = '100%';
    seedLockBtn.textContent = this.seedLocked
      ? 'Tohumu Sabitle: Açık'
      : 'Tohumu Sabitle: Kapalı';
    seedLockBtn.setAttribute('aria-pressed', String(this.seedLocked));
    seedLockBtn.addEventListener('click', () => {
      this.callbacks.onToggleSeedLock(!this.seedLocked);
    });

    jsonRow.append(exportBtn, copyJsonBtn, importLabel);
    advBody.append(seedRow, seedLockBtn, advGrid, jsonRow);
    advanced.append(summary, advBody);

    this.drawerBodyEl.append(identitySec, ringsGrid, patternSec, physGrid, toggleRow, speedSec, advanced);
  }

  private createFreshCustomDraft(): void {
    const id = `custom-re-${Date.now().toString(36)}-${this.draftCounter++}`;
    this.draft = {
      id,
      name: `Özel Arena #${this.draftCounter - 1}`,
      description: 'Özel halka ve top senaryosu',
      isCustom: true,
      seed: ((this.draft.seed * 1664525 + 1013904223) >>> 0) || 20260699,
      mode: 'escape',
      bounceRule: 'classic',
      melodyId: 'pentatonic',
      timbre: 'marimba',
      themeId: 'neon-prism',
      racers: [
        {
          id: 'c-r1',
          label: 'Yıldız',
          color: RACER_PALETTE[0],
          radius: DEFAULT_BALL_RADIUS,
          hpDisplay: 'center'
        }
      ],
      rules: {
        ringCount: 10,
        ringThickness: DEFAULT_RING_THICKNESS,
        gapAngleDeg: 44,
        rotationSpeedDeg: 58,
        rotationPattern: 'alternating',
        shrinkRings: true,
        shrinkRatePxPerSec: DEFAULT_SHRINK_RATE,
        oppositeGap: false,
        gravity: DEFAULT_GRAVITY,
        restitution: DEFAULT_RESTITUTION,
        ballCollisions: true,
        maxBalls: DEFAULT_MAX_BALLS,
        maxBallSpeed: DEFAULT_MAX_SPEED,
        maxDurationSec: DEFAULT_DURATION_SEC
      }
    };
    this.expandedRacerId = null;
    this.statusNotice = { kind: 'status', text: 'Yeni özel senaryo taslağı oluşturuldu.' };
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  private duplicateCurrentAsCustom(): void {
    const cloned = cloneScenario(this.draft);
    cloned.id = `custom-re-${Date.now().toString(36)}-${this.draftCounter++}`;
    cloned.isCustom = true;
    cloned.name = `${this.draft.name} (Kopya)`.slice(0, 40);
    this.draft = cloned;
    this.expandedRacerId = null;
    this.statusNotice = { kind: 'status', text: 'Kopya taslak oluşturuldu.' };
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  private downloadDraftJson(): void {
    const json = exportScenarioJson(this.draft);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.draft.id || 'ring-escape'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.statusNotice = { kind: 'status', text: 'Senaryo JSON olarak indirildi.' };
    this.syncState();
  }

  private makeSelectField(
    labelText: string,
    options: readonly { value: string; label: string }[],
    initialValue: string,
    onChange: (value: string) => void
  ): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 're-field';
    const lbl = document.createElement('span');
    lbl.className = 're-field-label';
    lbl.textContent = labelText;

    const select = document.createElement('select');
    select.className = 're-select is-compact';
    select.setAttribute('aria-label', labelText);
    for (const o of options) {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      select.append(opt);
    }
    select.value = initialValue;
    select.addEventListener('change', () => onChange(select.value));

    wrap.append(lbl, select);
    return wrap;
  }

  private makeNumberField(
    labelText: string,
    initialValue: number,
    min: number,
    max: number,
    step: number,
    onValidChange: (val: number) => void
  ): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 're-field';
    const lbl = document.createElement('span');
    lbl.className = 're-field-label';
    lbl.textContent = labelText;

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 're-input re-mono';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initialValue);
    input.setAttribute('aria-label', labelText);
    input.addEventListener('change', () => {
      const parsed = Number(input.value);
      const clamped = Number.isFinite(parsed)
        ? Math.max(min, Math.min(max, parsed))
        : initialValue;
      input.value = String(clamped);
      onValidChange(clamped);
    });

    wrap.append(lbl, input);
    return wrap;
  }

  private makeToggleBtn(
    label: string,
    initial: boolean,
    onToggle: (next: boolean) => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 're-btn';
    btn.textContent = label;
    btn.setAttribute('aria-pressed', String(initial));
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(next));
      onToggle(next);
    });
    return btn;
  }

  private toggleDrawer(force?: boolean): void {
    this.drawerOpen = force ?? !this.drawerOpen;
    this.syncState();
    if (this.drawerOpen) {
      requestAnimationFrame(() => this.audioStudio.redrawWaveform());
    }
  }

  private syncState(): void {
    this.drawerEl.classList.toggle('is-open', this.drawerOpen);
    this.deckBtn.setAttribute('aria-pressed', String(this.drawerOpen));
    this.deckBtn.setAttribute('aria-expanded', String(this.drawerOpen));

    for (const [tabId, btn] of this.tabButtons) {
      const selected = this.activeTab === tabId;
      btn.setAttribute('aria-selected', String(selected));
      if (tabId === 'balls') {
        btn.textContent = `Toplar & Mod (${this.draft.racers.length})`;
      }
    }

    for (const [rate, btn] of this.speedButtons) {
      btn.setAttribute('aria-pressed', String(this.speed === rate));
    }

    this.pauseBtn.innerHTML = '';
    this.pauseBtn.append(createIcon(this.paused ? 'play' : 'pause', 16));
    this.pauseBtn.setAttribute('aria-label', this.paused ? 'Devam Et' : 'Duraklat');
    this.pauseBtn.setAttribute('aria-pressed', String(this.paused));

    this.muteBtn.innerHTML = '';
    this.muteBtn.append(createIcon(this.muted ? 'volumeOff' : 'volumeOn', 16));
    this.muteBtn.setAttribute('aria-label', this.muted ? 'Sesi Aç' : 'Sesi Kapat');
    this.muteBtn.setAttribute('aria-pressed', String(this.muted));

    const resetLabel = this.seedLocked ? 'Aynı Tohumla Sıfırla (R)' : 'Yeni Maç / Sıfırla (R)';
    this.resetBtn.title = resetLabel;
    this.resetBtn.setAttribute('aria-label', resetLabel);

    const validation = normalizeScenario(this.draft);
    if (!validation.ok) {
      this.feedbackEl.hidden = false;
      this.feedbackEl.className = 're-alert';
      this.feedbackEl.setAttribute('role', 'alert');
      this.feedbackEl.textContent = validation.error;
    } else if (this.statusNotice) {
      this.feedbackEl.hidden = false;
      this.feedbackEl.className =
        this.statusNotice.kind === 'error' ? 're-alert' : 're-status-msg';
      this.feedbackEl.setAttribute(
        'role',
        this.statusNotice.kind === 'error' ? 'alert' : 'status'
      );
      this.feedbackEl.textContent = this.statusNotice.text;
    } else {
      this.feedbackEl.hidden = true;
      this.feedbackEl.textContent = '';
    }

    const isCustom = this.isCustomDraft();
    const isSaved = this.isSavedCustomId(this.draft.id);

    this.primaryBtn.textContent = isCustom ? 'Kaydet & Başlat' : 'Uygula ve Başlat';
    this.primaryBtn.disabled = !validation.ok;

    this.secondarySaveBtn.hidden = isCustom;
    this.secondarySaveBtn.disabled = !validation.ok;

    this.deleteBtn.hidden = !isSaved;
    this.deleteBtn.disabled = !isSaved;
  }

  private makeIconBtn(icon: IconName, label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 're-btn is-icon';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.append(createIcon(icon, 16));
    btn.addEventListener('click', onClick);
    return btn;
  }
}
