import type { HpDisplayMode } from '@games/core';
import { createProceduralEmblemDataUrl } from '../render/assets';
import {
  ABILITY_IDS,
  ABILITY_SPECS,
  cloneScenario,
  DEFAULT_BALL_RADIUS,
  DEFAULT_DURATION_SEC,
  MAX_BALL_RADIUS,
  MAX_CLONE_CAP,
  MAX_DURATION_SEC,
  MAX_RACERS,
  MIN_BALL_RADIUS,
  MIN_CLONE_CAP,
  MIN_DURATION_SEC,
  MIN_RACERS,
  normalizeScenario,
  RACER_PALETTE,
  resolveFusionName,
  type BallAbilityId,
  type LayoutMode,
  type RacerConfig,
  type ScenarioConfig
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

type DrawerTab = 'racers' | 'course';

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
  onLiveVisualUpdate: (racers: RacerConfig[]) => void;
  onSaveCustomScenario: (scenario: ScenarioConfig) => void;
  onDeleteCustomScenario: (scenarioId: string) => void;
}

export class BlockBreakerControls {
  private readonly root: HTMLElement;
  private readonly presets: readonly ScenarioConfig[];
  private customScenarios: readonly ScenarioConfig[];
  private readonly callbacks: ControlsCallbacks;
  private draft: ScenarioConfig;
  private activeTab: DrawerTab = 'racers';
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

  private renderShell(): void {
    this.root.innerHTML = '';

    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'bb-drawer';
    this.drawerEl.setAttribute('role', 'dialog');
    this.drawerEl.setAttribute('aria-label', 'Ayarlar');

    const drawerHead = document.createElement('div');
    drawerHead.className = 'bb-drawer-head';
    const title = document.createElement('h2');
    title.className = 'bb-drawer-title';
    title.textContent = 'Yarış Stüdyosu';
    const closeBtn = this.makeIconBtn('close', 'Kapat', () => this.toggleDrawer(false));
    drawerHead.append(title, closeBtn);

    const tabBar = document.createElement('div');
    tabBar.className = 'bb-tabs';
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'Ayar sekmeleri');

    const tabs: Array<{ id: DrawerTab; label: string }> = [
      { id: 'racers', label: 'Yarışçılar & Füzyon' },
      { id: 'course', label: 'Parkur & Kurallar' }
    ];
    for (const tabDef of tabs) {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = 'bb-tab';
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
    this.drawerBodyEl.className = 'bb-drawer-body';

    const footer = document.createElement('div');
    footer.className = 'bb-drawer-foot';

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.hidden = true;

    const footActions = document.createElement('div');
    footActions.className = 'bb-row';

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 'bb-btn is-primary';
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
    this.secondarySaveBtn.className = 'bb-btn';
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
    this.deleteBtn.className = 'bb-btn is-icon';
    this.deleteBtn.setAttribute('aria-label', 'Kayıtlı özel parkuru sil');
    this.deleteBtn.title = 'Sil';
    this.deleteBtn.append(createIcon('trash', 15));
    this.deleteBtn.addEventListener('click', () => {
      if (!this.isSavedCustomId(this.draft.id)) {
        return;
      }
      const deletedTitle = this.draft.title;
      this.statusNotice = { kind: 'status', text: `"${deletedTitle}" silindi.` };
      this.callbacks.onDeleteCustomScenario(this.draft.id);
    });

    footActions.append(this.primaryBtn, this.secondarySaveBtn, this.deleteBtn);
    footer.append(this.feedbackEl, footActions);

    this.drawerEl.append(drawerHead, tabBar, this.drawerBodyEl, footer);

    // Bottom Safe-Dock
    const dock = document.createElement('div');
    dock.className = 'bb-dock';

    this.scenarioSelect = document.createElement('select');
    this.scenarioSelect.className = 'bb-select bb-scenario-select';
    this.scenarioSelect.setAttribute('aria-label', 'Parkur seç');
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
    this.deckBtn.className = 'bb-btn';
    this.deckBtn.append(createIcon('sliders', 15), document.createTextNode('Ayarlar'));
    this.deckBtn.addEventListener('click', () => this.toggleDrawer());

    dock.append(this.scenarioSelect, this.pauseBtn, this.resetBtn, this.muteBtn, this.deckBtn);
    this.root.append(this.drawerEl, dock);
  }

  private renderScenarioOptions(): void {
    this.scenarioSelect.innerHTML = '';

    const presetGroup = document.createElement('optgroup');
    presetGroup.label = 'Hazır Parkurlar';
    for (const preset of this.presets) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = preset.title;
      presetGroup.append(opt);
    }
    this.scenarioSelect.append(presetGroup);

    if (this.customScenarios.length > 0) {
      const customGroup = document.createElement('optgroup');
      customGroup.label = 'Özel Parkurlar';
      for (const custom of this.customScenarios) {
        const opt = document.createElement('option');
        opt.value = custom.id;
        opt.textContent = custom.title;
        customGroup.append(opt);
      }
      this.scenarioSelect.append(customGroup);
    }

    const exists = this.isPresetId(this.draft.id) || this.isSavedCustomId(this.draft.id);
    if (!exists) {
      const draftOpt = document.createElement('option');
      draftOpt.value = '__draft__';
      draftOpt.textContent = `${this.draft.title} (Taslak)`;
      this.scenarioSelect.append(draftOpt);
      this.scenarioSelect.value = '__draft__';
    } else {
      this.scenarioSelect.value = this.draft.id;
    }
  }

  private renderActiveTab(): void {
    this.drawerBodyEl.innerHTML = '';
    this.speedButtons.clear();
    if (this.activeTab === 'racers') {
      this.renderRacersTab();
    } else {
      this.renderCourseTab();
    }
  }

  private maybeUpdateAutoLabel(
    racer: RacerConfig,
    prevPrimary: BallAbilityId,
    prevSecondary?: BallAbilityId
  ): void {
    const prevAuto = resolveFusionName(prevPrimary, prevSecondary);
    const prevBase = ABILITY_SPECS[prevPrimary].displayName;
    if (racer.label === prevAuto || racer.label === prevBase) {
      racer.label = resolveFusionName(racer.primaryAbility, racer.secondaryAbility);
    }
  }

  private renderRacersTab(): void {
    const sec = document.createElement('div');
    sec.className = 'bb-section';

    const header = document.createElement('div');
    header.className = 'bb-label';
    const countLabel = document.createElement('span');
    countLabel.textContent = `Yarışçılar (${this.draft.racers.length} / ${MAX_RACERS})`;

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'bb-btn';
    addBtn.disabled = this.draft.racers.length >= MAX_RACERS;
    addBtn.append(createIcon('plus', 14), document.createTextNode('Yarışçı'));
    addBtn.addEventListener('click', () => this.addRacer());

    header.append(countLabel, addBtn);

    const listEl = document.createElement('div');
    listEl.className = 'bb-racer-list';

    for (let idx = 0; idx < this.draft.racers.length; idx += 1) {
      const racer = this.draft.racers[idx]!;
      const isExpanded = this.expandedRacerId === racer.id;

      const card = document.createElement('div');
      card.className = 'bb-racer-card';

      const row = document.createElement('div');
      row.className = 'bb-racer-row';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.className = 'bb-color';
      colorInput.value = racer.color;
      colorInput.setAttribute('aria-label', `${racer.label} rengi`);
      colorInput.addEventListener('input', () => {
        racer.color = colorInput.value.toUpperCase();
        this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'bb-input';
      nameInput.value = racer.label;
      nameInput.maxLength = 24;
      nameInput.setAttribute('aria-label', `${racer.label} adı`);
      nameInput.addEventListener('input', () => {
        racer.label = nameInput.value.slice(0, 24) || racer.id;
        this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
      });

      const primarySelect = document.createElement('select');
      primarySelect.className = 'bb-select is-compact';
      primarySelect.setAttribute('aria-label', `${racer.label} ana yetenek`);
      for (const abilityId of ABILITY_IDS) {
        const opt = document.createElement('option');
        opt.value = abilityId;
        opt.textContent = ABILITY_SPECS[abilityId].displayName;
        primarySelect.append(opt);
      }
      primarySelect.value = racer.primaryAbility;
      primarySelect.addEventListener('change', () => {
        const prevPrimary = racer.primaryAbility;
        const prevSecondary = racer.secondaryAbility;
        const nextPrimary = primarySelect.value as BallAbilityId;
        racer.primaryAbility = nextPrimary;
        if (racer.secondaryAbility === nextPrimary) {
          racer.secondaryAbility = undefined;
        }
        racer.color = ABILITY_SPECS[nextPrimary].color;
        this.maybeUpdateAutoLabel(racer, prevPrimary, prevSecondary);
        this.renderActiveTab();
        this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
      });

      const secondarySelect = document.createElement('select');
      secondarySelect.className = 'bb-select is-compact';
      secondarySelect.setAttribute('aria-label', `${racer.label} füzyon yeteneği`);
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'Tekil';
      secondarySelect.append(noneOpt);
      for (const abilityId of ABILITY_IDS) {
        if (abilityId === racer.primaryAbility) {
          continue;
        }
        const opt = document.createElement('option');
        opt.value = abilityId;
        opt.textContent = `+ ${ABILITY_SPECS[abilityId].displayName}`;
        secondarySelect.append(opt);
      }
      secondarySelect.value = racer.secondaryAbility ?? '';
      secondarySelect.addEventListener('change', () => {
        const prevPrimary = racer.primaryAbility;
        const prevSecondary = racer.secondaryAbility;
        const val = secondarySelect.value as '' | BallAbilityId;
        racer.secondaryAbility = val === '' ? undefined : val;
        racer.accentColor = val
          ? ABILITY_SPECS[val].color
          : ABILITY_SPECS[racer.primaryAbility].accentColor;
        this.maybeUpdateAutoLabel(racer, prevPrimary, prevSecondary);
        this.renderActiveTab();
        this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
      });

      const detailBtn = this.makeIconBtn('chevronDown', `${racer.label} detay`, () => {
        this.expandedRacerId = isExpanded ? null : racer.id;
        this.renderActiveTab();
      });
      detailBtn.setAttribute('aria-expanded', String(isExpanded));
      detailBtn.setAttribute('aria-pressed', String(isExpanded));

      const removeBtn = this.makeIconBtn('trash', `${racer.label} yarışçısını sil`, () => {
        if (this.draft.racers.length <= MIN_RACERS) {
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
        if (this.draft.layoutMode === 'lanes-stacked' && this.draft.racers.length !== 2) {
          this.draft.layoutMode = 'lanes-vertical';
        }
        this.renderActiveTab();
        this.syncState();
      });
      removeBtn.disabled = this.draft.racers.length <= MIN_RACERS;

      row.append(
        colorInput,
        nameInput,
        primarySelect,
        secondarySelect,
        detailBtn,
        removeBtn
      );
      card.append(row);

      if (isExpanded) {
        card.append(this.buildRacerDetail(racer));
      }

      listEl.append(card);
    }

    sec.append(header, listEl);
    this.drawerBodyEl.append(sec);
  }

  private buildRacerDetail(racer: RacerConfig): HTMLDivElement {
    const detail = document.createElement('div');
    detail.className = 'bb-racer-detail';

    const grid = document.createElement('div');
    grid.className = 'bb-grid-2';

    const radiusField = this.makeNumberField(
      'Boyut (px)',
      racer.radius ?? DEFAULT_BALL_RADIUS,
      MIN_BALL_RADIUS,
      MAX_BALL_RADIUS,
      1,
      (val) => {
        racer.radius = Math.round(val);
      }
    );

    const displayField = document.createElement('div');
    displayField.className = 'bb-field';
    const displayLbl = document.createElement('span');
    displayLbl.className = 'bb-field-label';
    displayLbl.textContent = 'Güç Görünümü';
    const displaySelect = document.createElement('select');
    displaySelect.className = 'bb-select';
    displaySelect.setAttribute('aria-label', `${racer.label} güç stili`);
    const opts: Array<{ value: '' | HpDisplayMode; label: string }> = [
      { value: '', label: 'Oto' },
      { value: 'center', label: 'Orta' },
      { value: 'badge', label: 'Rozet' },
      { value: 'ring', label: 'Halka' }
    ];
    for (const o of opts) {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      displaySelect.append(opt);
    }
    displaySelect.value = racer.hpDisplay ?? '';
    displaySelect.addEventListener('change', () => {
      const val = displaySelect.value as '' | HpDisplayMode;
      racer.hpDisplay = val === '' ? undefined : val;
      this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
    });
    displayField.append(displayLbl, displaySelect);

    grid.append(radiusField, displayField);

    const avatarRow = document.createElement('div');
    avatarRow.className = 'bb-row';

    const fileLabel = document.createElement('label');
    fileLabel.className = 'bb-file-label';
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
      this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
    });
    fileLabel.append(
      createIcon('upload', 14),
      document.createTextNode('Avatar Yükle'),
      fileInput
    );

    const emblemBtn = document.createElement('button');
    emblemBtn.type = 'button';
    emblemBtn.className = 'bb-btn';
    emblemBtn.append(createIcon('spark', 14), document.createTextNode('Amblem'));
    emblemBtn.addEventListener('click', () => {
      racer.avatarUrl = createProceduralEmblemDataUrl(racer.label, racer.color);
      this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'bb-btn';
    clearBtn.textContent = 'Temizle';
    clearBtn.addEventListener('click', () => {
      const prevUrl = this.objectUrls.get(racer.id);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        this.objectUrls.delete(racer.id);
      }
      racer.avatarUrl = undefined;
      fileInput.value = '';
      this.callbacks.onLiveVisualUpdate(this.draft.racers.map((r) => ({ ...r })));
    });

    avatarRow.append(fileLabel, emblemBtn, clearBtn);
    detail.append(grid, avatarRow);
    return detail;
  }

  private renderCourseTab(): void {
    // 1. Parkur Adı + Yeni / Kopyala
    const identitySec = document.createElement('div');
    identitySec.className = 'bb-section';
    const identityLbl = document.createElement('div');
    identityLbl.className = 'bb-label';
    identityLbl.textContent = 'Parkur Adı';

    const nameRow = document.createElement('div');
    nameRow.className = 'bb-row';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'bb-input';
    nameInput.style.flex = '1 1 120px';
    nameInput.maxLength = 40;
    nameInput.value = this.draft.title;
    nameInput.setAttribute('aria-label', 'Parkur adı');
    nameInput.addEventListener('input', () => {
      this.draft.title = nameInput.value.slice(0, 40) || 'Özel Yarış';
      if (this.draft.mode !== 'custom' && !this.isPresetId(this.draft.id)) {
        this.draft.mode = 'custom';
      }
      this.renderScenarioOptions();
    });

    const newBtn = document.createElement('button');
    newBtn.type = 'button';
    newBtn.className = 'bb-btn';
    newBtn.append(createIcon('plus', 14), document.createTextNode('Yeni'));
    newBtn.addEventListener('click', () => this.createFreshCustomDraft());

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'bb-btn';
    copyBtn.append(createIcon('copy', 14), document.createTextNode('Kopyala'));
    copyBtn.addEventListener('click', () => this.duplicateCurrentAsCustom());

    nameRow.append(nameInput, newBtn, copyBtn);
    identitySec.append(identityLbl, nameRow);

    // 2. Parkur Düzeni (3 Layout Modes)
    const layoutSec = document.createElement('div');
    layoutSec.className = 'bb-section';
    const layoutLbl = document.createElement('div');
    layoutLbl.className = 'bb-label';
    layoutLbl.textContent = 'Parkur Düzeni';

    const layoutSeg = document.createElement('div');
    layoutSeg.className = 'bb-seg';

    const layouts: Array<{ id: LayoutMode; label: string; disabled?: boolean }> = [
      { id: 'lanes-vertical', label: 'Paralel' },
      {
        id: 'lanes-stacked',
        label: 'Üst / Alt',
        disabled: this.draft.racers.length !== 2
      },
      { id: 'shared-pit', label: 'Ortak Kuyu' }
    ];

    for (const def of layouts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bb-btn';
      btn.textContent = def.label;
      btn.disabled = Boolean(def.disabled);
      btn.setAttribute('aria-pressed', String(this.draft.layoutMode === def.id));
      btn.addEventListener('click', () => {
        this.draft.layoutMode = def.id;
        this.draft.course.ballCollisions = def.id === 'shared-pit';
        this.renderActiveTab();
        this.syncState();
      });
      layoutSeg.append(btn);
    }

    layoutSec.append(layoutLbl, layoutSeg);

    // 3. Kurallar (Top Çarpışması + Hız)
    const rulesSec = document.createElement('div');
    rulesSec.className = 'bb-section';
    const rulesLbl = document.createElement('div');
    rulesLbl.className = 'bb-label';
    rulesLbl.textContent = 'Çarpışma & Hız';

    const collisionBtn = document.createElement('button');
    collisionBtn.type = 'button';
    collisionBtn.className = 'bb-btn';
    collisionBtn.textContent = 'Top Çarpışması (Ortak Kuyu)';
    collisionBtn.disabled = this.draft.layoutMode !== 'shared-pit';
    collisionBtn.setAttribute('aria-pressed', String(this.draft.course.ballCollisions));
    collisionBtn.addEventListener('click', () => {
      this.draft.course.ballCollisions = !this.draft.course.ballCollisions;
      this.renderActiveTab();
    });

    const speedSeg = document.createElement('div');
    speedSeg.className = 'bb-seg';
    for (const rate of [0.5, 1, 2]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bb-btn bb-mono';
      btn.textContent = `${rate}×`;
      btn.setAttribute('aria-pressed', String(this.speed === rate));
      btn.addEventListener('click', () => {
        this.callbacks.onSetSpeed(rate);
      });
      this.speedButtons.set(rate, btn);
      speedSeg.append(btn);
    }

    rulesSec.append(rulesLbl, collisionBtn, speedSeg);

    // 4. Collapsible Gelişmiş Ayarlar
    const advanced = document.createElement('details');
    advanced.className = 'bb-advanced';
    advanced.open = this.advancedOpen;
    advanced.addEventListener('toggle', () => {
      this.advancedOpen = advanced.open;
    });

    const summary = document.createElement('summary');
    summary.append(document.createTextNode('Gelişmiş Ayarlar'), createIcon('chevronDown', 14));

    const advBody = document.createElement('div');
    advBody.className = 'bb-advanced-body';

    const seedRow = document.createElement('div');
    seedRow.className = 'bb-row';
    const seedInput = document.createElement('input');
    seedInput.type = 'number';
    seedInput.className = 'bb-input bb-mono';
    seedInput.style.flex = '1 1 100px';
    seedInput.value = String(this.draft.seed);
    seedInput.setAttribute('aria-label', 'Seed');
    seedInput.addEventListener('change', () => {
      const val = Number(seedInput.value);
      if (Number.isFinite(val)) {
        this.draft.seed = Math.max(1, Math.floor(Math.abs(val)));
        seedInput.value = String(this.draft.seed);
      }
    });

    const copySeedBtn = this.makeIconBtn('copy', 'Tohumu kopyala', () => {
      const seedValue = seedInput.value.trim() || String(this.draft.seed);
      this.copySeedToClipboard(seedValue, copySeedBtn);
    });

    const randomSeedBtn = this.makeIconBtn('dice', 'Rastgele Seed', () => {
      this.draft.seed = (this.draft.seed * 1664525 + 1013904223) >>> 0;
      seedInput.value = String(this.draft.seed);
    });
    seedRow.append(seedInput, copySeedBtn, randomSeedBtn);

    const limitsGrid = document.createElement('div');
    limitsGrid.className = 'bb-grid-2';
    limitsGrid.append(
      this.makeNumberField(
        'Klon Limiti',
        this.draft.course.maxBallsPerLane,
        MIN_CLONE_CAP,
        MAX_CLONE_CAP,
        2,
        (val) => {
          this.draft.course.maxBallsPerLane = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Süre Limiti (sn)',
        this.draft.course.maxDurationSec,
        MIN_DURATION_SEC,
        MAX_DURATION_SEC,
        5,
        (val) => {
          this.draft.course.maxDurationSec = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Yerçekimi',
        this.draft.course.gravity,
        200,
        1800,
        40,
        (val) => {
          this.draft.course.gravity = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Maks Hız',
        this.draft.course.maxBallSpeed,
        800,
        4200,
        100,
        (val) => {
          this.draft.course.maxBallSpeed = Math.round(val);
        }
      )
    );

    const jsonRow = document.createElement('div');
    jsonRow.className = 'bb-row';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'bb-btn';
    exportBtn.append(createIcon('download', 14), document.createTextNode('JSON İndir'));
    exportBtn.addEventListener('click', () => this.downloadDraftJson());

    const importLabel = document.createElement('label');
    importLabel.className = 'bb-file-label';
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
        this.statusNotice = { kind: 'status', text: `"${res.scenario.title}" yüklendi.` };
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
    seedLockBtn.className = 'bb-btn';
    seedLockBtn.style.width = '100%';
    seedLockBtn.textContent = this.seedLocked
      ? 'Tohumu Sabitle: Açık'
      : 'Tohumu Sabitle: Kapalı';
    seedLockBtn.setAttribute('aria-pressed', String(this.seedLocked));
    seedLockBtn.addEventListener('click', () => {
      this.callbacks.onToggleSeedLock(!this.seedLocked);
    });

    jsonRow.append(exportBtn, importLabel);
    advBody.append(seedRow, seedLockBtn, limitsGrid, jsonRow);
    advanced.append(summary, advBody);

    this.drawerBodyEl.append(identitySec, layoutSec, rulesSec, advanced);
  }

  private addRacer(): void {
    if (this.draft.racers.length >= MAX_RACERS) {
      return;
    }
    const existingIds = new Set(this.draft.racers.map((r) => r.id));
    let id = `custom-r${this.racerCounter}`;
    while (existingIds.has(id)) {
      this.racerCounter += 1;
      id = `custom-r${this.racerCounter}`;
    }
    this.racerCounter += 1;

    const index = this.draft.racers.length;
    const abilityId = ABILITY_IDS[index % ABILITY_IDS.length]!;
    const spec = ABILITY_SPECS[abilityId];

    this.draft.racers.push({
      id,
      label: spec.displayName,
      color: spec.color || RACER_PALETTE[index % RACER_PALETTE.length]!,
      accentColor: spec.accentColor,
      primaryAbility: abilityId,
      radius: DEFAULT_BALL_RADIUS
    });
    if (this.draft.layoutMode === 'lanes-stacked' && this.draft.racers.length !== 2) {
      this.draft.layoutMode = 'lanes-vertical';
    }
    this.statusNotice = null;
    this.renderActiveTab();
    this.syncState();
  }

  private createFreshCustomDraft(): void {
    const id = `custom-bb-${Date.now().toString(36)}-${this.draftCounter++}`;
    this.draft = {
      id,
      title: `Özel Yarış #${this.draftCounter - 1}`,
      description: 'Özel yetenek ve parkur yarışı',
      mode: 'custom',
      seed: ((this.draft.seed * 1664525 + 1013904223) >>> 0) || 20260599,
      layoutMode: 'lanes-vertical',
      racers: [
        {
          id: 'c-r1',
          label: 'Speedyslam',
          color: ABILITY_SPECS.speedy.color,
          accentColor: ABILITY_SPECS.slammy.color,
          primaryAbility: 'speedy',
          secondaryAbility: 'slammy',
          radius: DEFAULT_BALL_RADIUS
        },
        {
          id: 'c-r2',
          label: 'Duplilazer',
          color: ABILITY_SPECS.duplicator.color,
          accentColor: ABILITY_SPECS.lazer.color,
          primaryAbility: 'duplicator',
          secondaryAbility: 'lazer',
          radius: DEFAULT_BALL_RADIUS
        }
      ],
      course: {
        columns: 5,
        brickHeight: 34,
        brickGap: 6,
        spawnZoneHeight: 148,
        gravity: 880,
        maxBallSpeed: 2400,
        maxBallsPerLane: 24,
        maxDurationSec: DEFAULT_DURATION_SEC,
        ballCollisions: false,
        layers: [
          { rows: 3, hp: 18, kind: 'normal', color: '#38BDF8', pattern: 'solid' },
          { rows: 3, hp: 55, kind: 'normal', color: '#22C55E', pattern: 'checker' },
          { rows: 2, hp: 110, kind: 'armored', color: '#94A3B8', pattern: 'gate' },
          { rows: 3, hp: 220, kind: 'normal', color: '#EF4444', pattern: 'solid' }
        ]
      }
    };
    this.expandedRacerId = null;
    this.statusNotice = { kind: 'status', text: 'Yeni özel taslak oluşturuldu.' };
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  private duplicateCurrentAsCustom(): void {
    const cloned = cloneScenario(this.draft);
    cloned.id = `custom-bb-${Date.now().toString(36)}-${this.draftCounter++}`;
    cloned.mode = 'custom';
    cloned.title = `${this.draft.title} (Kopya)`.slice(0, 40);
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
    a.download = `${this.draft.id || 'block-breaker-race'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.statusNotice = { kind: 'status', text: 'Parkur JSON olarak indirildi.' };
    this.syncState();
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
    wrap.className = 'bb-field';
    const lbl = document.createElement('span');
    lbl.className = 'bb-field-label';
    lbl.textContent = labelText;

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'bb-input bb-mono';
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

  private toggleDrawer(force?: boolean): void {
    this.drawerOpen = force ?? !this.drawerOpen;
    this.syncState();
  }

  private syncState(): void {
    this.drawerEl.classList.toggle('is-open', this.drawerOpen);
    this.deckBtn.setAttribute('aria-pressed', String(this.drawerOpen));

    for (const [tabId, btn] of this.tabButtons) {
      const selected = this.activeTab === tabId;
      btn.setAttribute('aria-selected', String(selected));
      if (tabId === 'racers') {
        btn.textContent = `Yarışçılar & Füzyon (${this.draft.racers.length})`;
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
      this.feedbackEl.className = 'bb-alert';
      this.feedbackEl.setAttribute('role', 'alert');
      this.feedbackEl.textContent = validation.error;
    } else if (this.statusNotice) {
      this.feedbackEl.hidden = false;
      this.feedbackEl.className =
        this.statusNotice.kind === 'error' ? 'bb-alert' : 'bb-status-msg';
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

    this.primaryBtn.textContent = isCustom ? 'Kaydet & Başlat' : 'Başlat';
    this.primaryBtn.disabled = !validation.ok;

    this.secondarySaveBtn.hidden = isCustom;
    this.secondarySaveBtn.disabled = !validation.ok;

    this.deleteBtn.hidden = !isSaved;
    this.deleteBtn.disabled = !isSaved;
  }

  private makeIconBtn(icon: IconName, label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bb-btn is-icon';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.append(createIcon(icon, 16));
    btn.addEventListener('click', onClick);
    return btn;
  }
}
