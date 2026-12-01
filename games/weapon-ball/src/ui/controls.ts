import type { HpDisplayMode } from '@games/core';
import { createProceduralEmblemDataUrl } from '../render/assets';
import {
  ARMED_WEAPON_IDS,
  cloneScenario,
  FIGHTER_PALETTE,
  isTeamBattle,
  MAX_ARENA_SIZE,
  MAX_DURATION_SEC,
  MAX_FIGHTERS,
  MAX_HP,
  MAX_RADIUS_SCALE,
  MAX_SHRINK_RATE,
  MIN_ARENA_SIZE,
  MIN_DURATION_SEC,
  MIN_FIGHTERS,
  MIN_HP,
  MIN_INITIAL_ARENA_SIZE,
  MIN_RADIUS_SCALE,
  MIN_SHRINK_RATE,
  normalizeScenario,
  resolveTeamColorMap,
  TEAM_PALETTE,
  WEAPON_IDS,
  WEAPON_SPECS,
  type FighterConfig,
  type ScenarioConfig,
  type WeaponId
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

type DrawerTab = 'roster' | 'rules';

interface TeamEntry {
  name: string;
  color: string;
}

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
    volumeOn: ['M11 5L6 9H2v6h4l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7', 'M18.5 5.5a9 9 0 0 1 0 13'],
    volumeOff: ['M11 5L6 9H2v6h4l5 4V5z', 'M22 9l-6 6', 'M16 9l6 6'],
    sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M2 14h4', 'M10 8h4', 'M18 16h4'],
    close: ['M18 6L6 18', 'M6 6l12 12'],
    dice: ['M4 4h16v16H4z', 'M8.5 8.5h.01', 'M15.5 8.5h.01', 'M12 12h.01', 'M8.5 15.5h.01', 'M15.5 15.5h.01'],
    upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12'],
    spark: ['M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z'],
    plus: ['M12 5v14', 'M5 12h14'],
    trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6', 'M14 11v6'],
    download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
    copy: ['M8 8h12v12H8z', 'M4 16H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v1'],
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
  onLiveVisualUpdate: (fighters: FighterConfig[]) => void;
  onSaveCustomScenario: (scenario: ScenarioConfig) => void;
  onDeleteCustomScenario: (scenarioId: string) => void;
}

export class WeaponBallControls {
  private readonly root: HTMLElement;
  private readonly presets: readonly ScenarioConfig[];
  private customScenarios: readonly ScenarioConfig[];
  private readonly callbacks: ControlsCallbacks;
  private draft: ScenarioConfig;
  private teams: TeamEntry[] = [];
  private activeTab: DrawerTab = 'roster';
  private expandedFighterId: string | null = null;
  private advancedOpen = false;
  private paused = false;
  private muted = false;
  private speed = 1;
  private seedLocked = false;
  private drawerOpen = false;
  private draftCounter = 1;
  private fighterCounter = 1;
  private statusNotice: { kind: 'status' | 'error'; text: string } | null = null;
  private seedCopyTimer: number | null = null;
  private readonly objectUrls = new Map<string, string>();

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
    this.syncTeamsFromDraft();
    this.renderShell();
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  setScenario(scenario: ScenarioConfig): void {
    this.draft = cloneScenario(scenario);
    this.expandedFighterId = null;
    this.syncTeamsFromDraft();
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

  private syncTeamsFromDraft(): void {
    const colorMap = resolveTeamColorMap(this.draft.fighters);
    const seen = new Set<string>();
    const list: TeamEntry[] = [];
    for (const fighter of this.draft.fighters) {
      const name = fighter.team?.trim() || fighter.id;
      fighter.team = name;
      if (!seen.has(name)) {
        seen.add(name);
        list.push({
          name,
          color: colorMap.get(name) ?? TEAM_PALETTE[list.length % TEAM_PALETTE.length]!
        });
      }
    }
    this.teams = list;
  }

  private isSavedCustomId(id: string): boolean {
    return this.customScenarios.some((s) => s.id === id);
  }

  private isPresetId(id: string): boolean {
    return this.presets.some((s) => s.id === id);
  }

  private isCustomDraft(): boolean {
    return this.draft.mode === 'custom' || this.isSavedCustomId(this.draft.id) || !this.isPresetId(this.draft.id);
  }

  private renderShell(): void {
    this.root.innerHTML = '';

    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'wb-drawer';
    this.drawerEl.setAttribute('role', 'dialog');
    this.drawerEl.setAttribute('aria-label', 'Ayarlar');

    const drawerHead = document.createElement('div');
    drawerHead.className = 'wb-drawer-head';
    const title = document.createElement('h2');
    title.className = 'wb-drawer-title';
    title.textContent = 'Ayarlar';
    const closeBtn = this.makeIconBtn('close', 'Kapat', () => this.toggleDrawer(false));
    drawerHead.append(title, closeBtn);

    const tabBar = document.createElement('div');
    tabBar.className = 'wb-tabs';
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', 'Ayar sekmeleri');

    const tabs: Array<{ id: DrawerTab; label: string }> = [
      { id: 'roster', label: 'Kadro & Takımlar' },
      { id: 'rules', label: 'Oyun Ayarları' }
    ];
    for (const tabDef of tabs) {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = 'wb-tab';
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
    this.drawerBodyEl.className = 'wb-drawer-body';

    const footer = document.createElement('div');
    footer.className = 'wb-drawer-foot';

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.hidden = true;

    const footActions = document.createElement('div');
    footActions.className = 'wb-row';

    this.primaryBtn = document.createElement('button');
    this.primaryBtn.type = 'button';
    this.primaryBtn.className = 'wb-btn is-primary';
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
    this.secondarySaveBtn.className = 'wb-btn';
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
    this.deleteBtn.className = 'wb-btn is-icon';
    this.deleteBtn.setAttribute('aria-label', 'Kayıtlı özel modu sil');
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

    // Compact Bottom Safe-Dock
    const dock = document.createElement('div');
    dock.className = 'wb-dock';

    this.scenarioSelect = document.createElement('select');
    this.scenarioSelect.className = 'wb-select wb-scenario-select';
    this.scenarioSelect.setAttribute('aria-label', 'Mod seç');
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
    this.deckBtn.className = 'wb-btn';
    this.deckBtn.append(createIcon('sliders', 15), document.createTextNode('Ayarlar'));
    this.deckBtn.addEventListener('click', () => this.toggleDrawer());

    dock.append(this.scenarioSelect, this.pauseBtn, this.resetBtn, this.muteBtn, this.deckBtn);
    this.root.append(this.drawerEl, dock);
  }

  private renderScenarioOptions(): void {
    this.scenarioSelect.innerHTML = '';

    const presetGroup = document.createElement('optgroup');
    presetGroup.label = 'Hazır Modlar';
    for (const preset of this.presets) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = preset.name;
      presetGroup.append(opt);
    }
    this.scenarioSelect.append(presetGroup);

    if (this.customScenarios.length > 0) {
      const customGroup = document.createElement('optgroup');
      customGroup.label = 'Özel Modlar';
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
    if (this.activeTab === 'roster') {
      this.renderRosterTab();
    } else {
      this.renderRulesTab();
    }
  }

  private renderRosterTab(): void {
    // 1. Compact Teams Bar
    const teamSec = document.createElement('div');
    teamSec.className = 'wb-section';

    const teamHeader = document.createElement('div');
    teamHeader.className = 'wb-label';
    const teamTitle = document.createElement('span');
    teamTitle.textContent = `Takımlar (${this.teams.length})`;

    const teamActions = document.createElement('div');
    teamActions.className = 'wb-row';

    const ffaBtn = document.createElement('button');
    ffaBtn.type = 'button';
    ffaBtn.className = 'wb-btn';
    ffaBtn.textContent = 'Tekli';
    ffaBtn.addEventListener('click', () => {
      this.draft.fighters.forEach((f, idx) => {
        f.team = `Solo ${idx + 1}`;
        f.accentColor = undefined;
      });
      this.syncTeamsFromDraft();
      this.renderActiveTab();
      this.syncState();
      this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
    });

    const split2Btn = document.createElement('button');
    split2Btn.type = 'button';
    split2Btn.className = 'wb-btn';
    split2Btn.textContent = '2 Takım';
    split2Btn.addEventListener('click', () => {
      const half = Math.ceil(this.draft.fighters.length / 2);
      this.draft.fighters.forEach((f, idx) => {
        const isTeamA = idx < half;
        f.team = isTeamA ? 'Team A' : 'Team B';
        f.accentColor = isTeamA ? TEAM_PALETTE[0]! : TEAM_PALETTE[1]!;
      });
      this.syncTeamsFromDraft();
      this.renderActiveTab();
      this.syncState();
      this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
    });

    const bossBtn = document.createElement('button');
    bossBtn.type = 'button';
    bossBtn.className = 'wb-btn';
    bossBtn.textContent = 'Boss';
    bossBtn.addEventListener('click', () => {
      const lastIdx = this.draft.fighters.length - 1;
      this.draft.fighters.forEach((f, idx) => {
        if (idx === lastIdx) {
          f.team = 'Boss';
          f.accentColor = TEAM_PALETTE[0]!;
          f.maxHp = Math.max(400, f.maxHp);
          f.radiusScale = 1.6;
        } else {
          f.team = 'Challengers';
          f.accentColor = TEAM_PALETTE[1]!;
          f.radiusScale = 1;
        }
      });
      this.draft.mode = 'boss-raid';
      this.syncTeamsFromDraft();
      this.renderActiveTab();
      this.syncState();
      this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
    });

    const addTeamBtn = document.createElement('button');
    addTeamBtn.type = 'button';
    addTeamBtn.className = 'wb-btn';
    addTeamBtn.append(createIcon('plus', 14), document.createTextNode('Takım'));
    addTeamBtn.addEventListener('click', () => this.addNewTeam());

    teamActions.append(ffaBtn, split2Btn, bossBtn, addTeamBtn);
    teamHeader.append(teamTitle);

    const teamListEl = document.createElement('div');
    teamListEl.className = 'wb-fighter-list';

    for (let i = 0; i < this.teams.length; i += 1) {
      const team = this.teams[i]!;
      const memberCount = this.draft.fighters.filter((f) => f.team === team.name).length;

      const row = document.createElement('div');
      row.className = 'wb-team-row';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.className = 'wb-color';
      colorInput.value = team.color;
      colorInput.setAttribute('aria-label', `${team.name} takım rengi`);
      colorInput.addEventListener('input', () => {
        team.color = colorInput.value.toUpperCase();
        for (const f of this.draft.fighters) {
          if (f.team === team.name) {
            f.accentColor = team.color;
          }
        }
        this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'wb-input';
      nameInput.style.flex = '1 1 100px';
      nameInput.maxLength = 24;
      nameInput.value = team.name;
      nameInput.setAttribute('aria-label', `${team.name} takım adı`);
      nameInput.addEventListener('change', () => {
        const nextName = nameInput.value.trim().slice(0, 24);
        const duplicate = this.teams.some((other, idx) => idx !== i && other.name === nextName);
        if (!nextName || duplicate) {
          nameInput.value = team.name;
          if (duplicate) {
            this.statusNotice = { kind: 'error', text: 'Bu takım adı zaten mevcut.' };
            this.syncState();
          }
          return;
        }
        const prevName = team.name;
        team.name = nextName;
        for (const f of this.draft.fighters) {
          if (f.team === prevName) {
            f.team = nextName;
          }
        }
        this.statusNotice = null;
        this.renderActiveTab();
        this.syncState();
      });

      const countPill = document.createElement('span');
      countPill.className = 'wb-pill-count';
      countPill.textContent = `${memberCount} top`;

      const delBtn = this.makeIconBtn('trash', `${team.name} takımını sil`, () => {
        if (this.teams.length <= 2) {
          return;
        }
        const removed = this.teams.splice(i, 1)[0]!;
        const fallback = this.teams[0]!;
        for (const f of this.draft.fighters) {
          if (f.team === removed.name) {
            f.team = fallback.name;
            f.accentColor = fallback.color;
          }
        }
        this.renderActiveTab();
        this.syncState();
        this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
      });
      delBtn.disabled = this.teams.length <= 2;

      row.append(colorInput, nameInput, countPill, delBtn);
      teamListEl.append(row);
    }

    teamSec.append(teamHeader, teamActions, teamListEl);

    // 2. Single-Row Fighters List + Progressive Detail
    const fightersSec = document.createElement('div');
    fightersSec.className = 'wb-section';

    const header = document.createElement('div');
    header.className = 'wb-label';
    const countLabel = document.createElement('span');
    countLabel.textContent = `Savaşçılar (${this.draft.fighters.length} / ${MAX_FIGHTERS})`;

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'wb-btn';
    addBtn.disabled = this.draft.fighters.length >= MAX_FIGHTERS;
    addBtn.append(createIcon('plus', 14), document.createTextNode('Top'));
    addBtn.addEventListener('click', () => this.addFighter());

    header.append(countLabel, addBtn);

    const listEl = document.createElement('div');
    listEl.className = 'wb-fighter-list';

    for (let idx = 0; idx < this.draft.fighters.length; idx += 1) {
      const fighter = this.draft.fighters[idx]!;
      const isExpanded = this.expandedFighterId === fighter.id;

      const card = document.createElement('div');
      card.className = 'wb-fighter-card';

      const row = document.createElement('div');
      row.className = 'wb-fighter-row';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.className = 'wb-color';
      colorInput.value = fighter.color;
      colorInput.setAttribute('aria-label', `${fighter.label} rengi`);
      colorInput.addEventListener('input', () => {
        fighter.color = colorInput.value.toUpperCase();
        this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'wb-input';
      nameInput.value = fighter.label;
      nameInput.maxLength = 18;
      nameInput.setAttribute('aria-label', `${fighter.label} adı`);
      nameInput.addEventListener('input', () => {
        fighter.label = nameInput.value.slice(0, 18) || fighter.id;
        this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
      });

      const weaponSelect = document.createElement('select');
      weaponSelect.className = 'wb-select is-compact';
      weaponSelect.setAttribute('aria-label', `${fighter.label} silahı`);
      for (const weaponId of WEAPON_IDS) {
        const opt = document.createElement('option');
        opt.value = weaponId;
        opt.textContent = WEAPON_SPECS[weaponId].name;
        weaponSelect.append(opt);
      }
      weaponSelect.value = fighter.weaponId;
      weaponSelect.addEventListener('change', () => {
        fighter.weaponId = weaponSelect.value as WeaponId;
      });

      const teamSelect = document.createElement('select');
      teamSelect.className = 'wb-select is-compact';
      teamSelect.setAttribute('aria-label', `${fighter.label} takımı`);
      for (const t of this.teams) {
        const opt = document.createElement('option');
        opt.value = t.name;
        opt.textContent = t.name;
        teamSelect.append(opt);
      }
      const currentTeam = fighter.team?.trim() || fighter.id;
      if (!this.teams.some((t) => t.name === currentTeam)) {
        const opt = document.createElement('option');
        opt.value = currentTeam;
        opt.textContent = currentTeam;
        teamSelect.append(opt);
      }
      teamSelect.value = currentTeam;
      teamSelect.addEventListener('change', () => {
        const nextTeam = teamSelect.value;
        fighter.team = nextTeam;
        const matched = this.teams.find((t) => t.name === nextTeam);
        if (matched) {
          fighter.accentColor = matched.color;
        }
        this.renderActiveTab();
        this.syncState();
        this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
      });

      const detailBtn = this.makeIconBtn('chevronDown', `${fighter.label} detayları`, () => {
        this.expandedFighterId = isExpanded ? null : fighter.id;
        this.renderActiveTab();
      });
      detailBtn.setAttribute('aria-expanded', String(isExpanded));
      detailBtn.setAttribute('aria-pressed', String(isExpanded));

      const removeBtn = this.makeIconBtn('trash', `${fighter.label} topunu sil`, () => {
        if (this.draft.fighters.length <= MIN_FIGHTERS) {
          return;
        }
        const prevUrl = this.objectUrls.get(fighter.id);
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl);
          this.objectUrls.delete(fighter.id);
        }
        if (this.expandedFighterId === fighter.id) {
          this.expandedFighterId = null;
        }
        this.draft.fighters.splice(idx, 1);
        this.renderActiveTab();
        this.syncState();
      });
      removeBtn.disabled = this.draft.fighters.length <= MIN_FIGHTERS;

      row.append(colorInput, nameInput, weaponSelect, teamSelect, detailBtn, removeBtn);
      card.append(row);

      if (isExpanded) {
        card.append(this.buildFighterDetail(fighter));
      }

      listEl.append(card);
    }

    fightersSec.append(header, listEl);
    this.drawerBodyEl.append(teamSec, fightersSec);
  }

  private buildFighterDetail(fighter: FighterConfig): HTMLDivElement {
    const detail = document.createElement('div');
    detail.className = 'wb-fighter-detail';

    const grid = document.createElement('div');
    grid.className = 'wb-grid-2';

    const hpField = this.makeNumberField(
      'Max HP',
      fighter.maxHp,
      MIN_HP,
      MAX_HP,
      10,
      (val) => {
        fighter.maxHp = Math.round(val);
      }
    );

    const scaleField = this.makeNumberField(
      'Boyut (0.7× – 2.0×)',
      fighter.radiusScale ?? 1,
      MIN_RADIUS_SCALE,
      MAX_RADIUS_SCALE,
      0.1,
      (val) => {
        fighter.radiusScale = Number(val.toFixed(2));
      }
    );

    grid.append(hpField, scaleField);

    const hpStyleField = document.createElement('div');
    hpStyleField.className = 'wb-field';
    const hpStyleLbl = document.createElement('span');
    hpStyleLbl.className = 'wb-field-label';
    hpStyleLbl.textContent = 'HP Görünümü';
    const hpSelect = document.createElement('select');
    hpSelect.className = 'wb-select';
    hpSelect.setAttribute('aria-label', `${fighter.label} HP stili`);
    const hpOptions: Array<{ value: '' | HpDisplayMode; label: string }> = [
      { value: '', label: 'Oto' },
      { value: 'center', label: 'Orta' },
      { value: 'badge', label: 'Rozet' },
      { value: 'ring', label: 'Halka' }
    ];
    for (const optDef of hpOptions) {
      const opt = document.createElement('option');
      opt.value = optDef.value;
      opt.textContent = optDef.label;
      hpSelect.append(opt);
    }
    hpSelect.value = fighter.hpDisplay ?? '';
    hpSelect.addEventListener('change', () => {
      const val = hpSelect.value as '' | HpDisplayMode;
      fighter.hpDisplay = val === '' ? undefined : val;
      this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
    });
    hpStyleField.append(hpStyleLbl, hpSelect);

    const avatarRow = document.createElement('div');
    avatarRow.className = 'wb-row';

    const fileLabel = document.createElement('label');
    fileLabel.className = 'wb-file-label';
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) {
        return;
      }
      const prevUrl = this.objectUrls.get(fighter.id);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
      }
      const nextUrl = URL.createObjectURL(file);
      this.objectUrls.set(fighter.id, nextUrl);
      fighter.avatarUrl = nextUrl;
      this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
    });
    fileLabel.append(createIcon('upload', 14), document.createTextNode('Resim'), fileInput);

    const sampleBtn = document.createElement('button');
    sampleBtn.type = 'button';
    sampleBtn.className = 'wb-btn';
    sampleBtn.append(createIcon('spark', 14), document.createTextNode('Logo'));
    sampleBtn.addEventListener('click', () => {
      fighter.avatarUrl = createProceduralEmblemDataUrl(fighter.label, fighter.color);
      this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'wb-btn';
    clearBtn.textContent = 'Temizle';
    clearBtn.addEventListener('click', () => {
      const prevUrl = this.objectUrls.get(fighter.id);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        this.objectUrls.delete(fighter.id);
      }
      fighter.avatarUrl = undefined;
      fileInput.value = '';
      this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
    });

    avatarRow.append(fileLabel, sampleBtn, clearBtn);
    detail.append(grid, hpStyleField, avatarRow);
    return detail;
  }

  private renderRulesTab(): void {
    // 1. Mod Adı + Yeni / Kopyala
    const identitySec = document.createElement('div');
    identitySec.className = 'wb-section';
    const identityLabel = document.createElement('div');
    identityLabel.className = 'wb-label';
    identityLabel.textContent = 'Mod Adı';

    const nameRow = document.createElement('div');
    nameRow.className = 'wb-row';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'wb-input';
    nameInput.style.flex = '1 1 120px';
    nameInput.maxLength = 32;
    nameInput.value = this.draft.name;
    nameInput.setAttribute('aria-label', 'Mod adı');
    nameInput.addEventListener('input', () => {
      this.draft.name = nameInput.value.slice(0, 32) || 'Özel Mod';
      if (this.draft.mode !== 'custom' && !this.isPresetId(this.draft.id)) {
        this.draft.mode = 'custom';
      }
      this.renderScenarioOptions();
    });

    const newBtn = document.createElement('button');
    newBtn.type = 'button';
    newBtn.className = 'wb-btn';
    newBtn.append(createIcon('plus', 14), document.createTextNode('Yeni'));
    newBtn.addEventListener('click', () => this.createFreshCustomDraft());

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'wb-btn';
    copyBtn.append(createIcon('copy', 14), document.createTextNode('Kopyala'));
    copyBtn.addEventListener('click', () => this.duplicateCurrentAsCustom());

    nameRow.append(nameInput, newBtn, copyBtn);
    identitySec.append(identityLabel, nameRow);

    // 2. Silah Modu (Sabit / Kutu / Çark)
    const weaponSec = document.createElement('div');
    weaponSec.className = 'wb-section';
    const weaponLbl = document.createElement('div');
    weaponLbl.className = 'wb-label';
    weaponLbl.textContent = 'Silah Modu';

    const weaponSeg = document.createElement('div');
    weaponSeg.className = 'wb-seg';

    const fixedBtn = document.createElement('button');
    fixedBtn.type = 'button';
    fixedBtn.className = 'wb-btn';
    fixedBtn.textContent = 'Sabit';
    fixedBtn.setAttribute(
      'aria-pressed',
      String(this.draft.weaponMode === 'fixed' && !this.draft.introWheel)
    );
    fixedBtn.addEventListener('click', () => {
      this.draft.weaponMode = 'fixed';
      this.draft.introWheel = false;
      this.renderActiveTab();
      this.syncState();
    });

    const pickupBtn = document.createElement('button');
    pickupBtn.type = 'button';
    pickupBtn.className = 'wb-btn';
    pickupBtn.textContent = 'Kutu';
    pickupBtn.setAttribute('aria-pressed', String(this.draft.weaponMode === 'pickup'));
    pickupBtn.addEventListener('click', () => {
      this.draft.weaponMode = 'pickup';
      this.draft.introWheel = false;
      this.renderActiveTab();
      this.syncState();
    });

    const wheelBtn = document.createElement('button');
    wheelBtn.type = 'button';
    wheelBtn.className = 'wb-btn';
    wheelBtn.textContent = 'Çark';
    wheelBtn.setAttribute(
      'aria-pressed',
      String(this.draft.weaponMode === 'fixed' && this.draft.introWheel)
    );
    wheelBtn.addEventListener('click', () => {
      this.draft.weaponMode = 'fixed';
      this.draft.introWheel = true;
      this.renderActiveTab();
      this.syncState();
    });

    weaponSeg.append(fixedBtn, pickupBtn, wheelBtn);
    weaponSec.append(weaponLbl, weaponSeg);

    // 3. Kurallar (Yerçekimi / Daralan Arena)
    const rulesSec = document.createElement('div');
    rulesSec.className = 'wb-section';
    const rulesLbl = document.createElement('div');
    rulesLbl.className = 'wb-label';
    rulesLbl.textContent = 'Arena Kuralları';

    const toggleRow = document.createElement('div');
    toggleRow.className = 'wb-row';

    const gravityBtn = document.createElement('button');
    gravityBtn.type = 'button';
    gravityBtn.className = 'wb-btn';
    gravityBtn.style.flex = '1 1 120px';
    gravityBtn.textContent = 'Yerçekimi';
    gravityBtn.setAttribute('aria-pressed', String(this.draft.arena.gravityEnabled));
    gravityBtn.addEventListener('click', () => {
      this.draft.arena.gravityEnabled = !this.draft.arena.gravityEnabled;
      this.renderActiveTab();
    });

    const shrinkBtn = document.createElement('button');
    shrinkBtn.type = 'button';
    shrinkBtn.className = 'wb-btn';
    shrinkBtn.style.flex = '1 1 120px';
    shrinkBtn.textContent = 'Daralan Arena';
    shrinkBtn.setAttribute('aria-pressed', String(this.draft.arena.shrinkArena));
    shrinkBtn.addEventListener('click', () => {
      this.draft.arena.shrinkArena = !this.draft.arena.shrinkArena;
      if (this.draft.arena.shrinkArena && this.draft.arena.shrinkRate <= 0) {
        this.draft.arena.shrinkRate = 8;
      }
      this.renderActiveTab();
    });

    toggleRow.append(gravityBtn, shrinkBtn);
    rulesSec.append(rulesLbl, toggleRow);

    // 4. Oyun Hızı
    const speedSec = document.createElement('div');
    speedSec.className = 'wb-section';
    const speedLbl = document.createElement('div');
    speedLbl.className = 'wb-label';
    speedLbl.textContent = 'Oyun Hızı';

    const speedSeg = document.createElement('div');
    speedSeg.className = 'wb-seg';
    for (const rate of [0.5, 1, 2]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-btn wb-mono';
      btn.textContent = `${rate}×`;
      btn.setAttribute('aria-pressed', String(this.speed === rate));
      btn.addEventListener('click', () => {
        this.callbacks.onSetSpeed(rate);
      });
      this.speedButtons.set(rate, btn);
      speedSeg.append(btn);
    }
    speedSec.append(speedLbl, speedSeg);

    // 5. Collapsible Gelişmiş Ayarlar
    const advanced = document.createElement('details');
    advanced.className = 'wb-advanced';
    advanced.open = this.advancedOpen;
    advanced.addEventListener('toggle', () => {
      this.advancedOpen = advanced.open;
    });

    const summary = document.createElement('summary');
    summary.append(document.createTextNode('Gelişmiş Ayarlar'), createIcon('chevronDown', 14));

    const advBody = document.createElement('div');
    advBody.className = 'wb-advanced-body';

    const seedRow = document.createElement('div');
    seedRow.className = 'wb-row';

    const seedInput = document.createElement('input');
    seedInput.type = 'number';
    seedInput.className = 'wb-input wb-mono';
    seedInput.style.flex = '1 1 100px';
    seedInput.value = String(this.draft.seed);
    seedInput.setAttribute('aria-label', 'Seed');
    seedInput.addEventListener('change', () => {
      const val = Number(seedInput.value);
      if (Number.isFinite(val)) {
        this.draft.seed = Math.max(0, Math.floor(val));
        seedInput.value = String(this.draft.seed);
      }
    });

    const copySeedBtn = this.makeIconBtn('copy', 'Tohumu kopyala', () => {
      const seedValue = seedInput.value.trim() || String(this.draft.seed);
      this.copySeedToClipboard(seedValue, copySeedBtn);
    });

    const randomSeedBtn = this.makeIconBtn('dice', 'Rastgele Seed', () => {
      this.draft.seed = (this.draft.seed * 1664525 + 1013904223) % 99999;
      seedInput.value = String(this.draft.seed);
    });
    seedRow.append(seedInput, copySeedBtn, randomSeedBtn);

    const arenaGrid = document.createElement('div');
    arenaGrid.className = 'wb-grid-2';
    arenaGrid.append(
      this.makeNumberField(
        'Başlangıç Boyutu (px)',
        this.draft.arena.initialSize,
        MIN_INITIAL_ARENA_SIZE,
        MAX_ARENA_SIZE,
        20,
        (val) => {
          this.draft.arena.initialSize = Math.round(val);
          if (this.draft.arena.minSize > this.draft.arena.initialSize) {
            this.draft.arena.minSize = this.draft.arena.initialSize;
          }
          this.renderActiveTab();
        }
      ),
      this.makeNumberField(
        'Min Boyut (px)',
        this.draft.arena.minSize,
        MIN_ARENA_SIZE,
        this.draft.arena.initialSize,
        20,
        (val) => {
          this.draft.arena.minSize = Math.round(val);
        }
      ),
      this.makeNumberField(
        'Daralma Hızı (px/s)',
        this.draft.arena.shrinkRate,
        MIN_SHRINK_RATE,
        MAX_SHRINK_RATE,
        1,
        (val) => {
          this.draft.arena.shrinkRate = Number(val.toFixed(1));
        },
        !this.draft.arena.shrinkArena
      ),
      this.makeNumberField(
        'Süre Limiti (sn)',
        this.draft.maxDurationSec ?? 120,
        MIN_DURATION_SEC,
        MAX_DURATION_SEC,
        5,
        (val) => {
          this.draft.maxDurationSec = Math.round(val);
        }
      )
    );

    const jsonRow = document.createElement('div');
    jsonRow.className = 'wb-row';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'wb-btn';
    exportBtn.append(createIcon('download', 14), document.createTextNode('JSON İndir'));
    exportBtn.addEventListener('click', () => this.downloadDraftJson());

    const importLabel = document.createElement('label');
    importLabel.className = 'wb-file-label';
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
        this.expandedFighterId = null;
        this.syncTeamsFromDraft();
        this.statusNotice = { kind: 'status', text: `"${res.scenario.name}" yüklendi.` };
        this.renderScenarioOptions();
        this.renderActiveTab();
        this.syncState();
      });
      importInput.value = '';
    });
    importLabel.append(createIcon('upload', 14), document.createTextNode('JSON Yükle'), importInput);

    const seedLockBtn = document.createElement('button');
    seedLockBtn.type = 'button';
    seedLockBtn.className = 'wb-btn';
    seedLockBtn.style.width = '100%';
    seedLockBtn.textContent = this.seedLocked
      ? 'Tohumu Sabitle: Açık'
      : 'Tohumu Sabitle: Kapalı';
    seedLockBtn.setAttribute('aria-pressed', String(this.seedLocked));
    seedLockBtn.addEventListener('click', () => {
      this.callbacks.onToggleSeedLock(!this.seedLocked);
    });

    jsonRow.append(exportBtn, importLabel);
    advBody.append(seedRow, seedLockBtn, arenaGrid, jsonRow);
    advanced.append(summary, advBody);

    this.drawerBodyEl.append(identitySec, weaponSec, rulesSec, speedSec, advanced);
  }

  private addNewTeam(): void {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let name = `Team ${this.teams.length + 1}`;
    for (let i = 0; i < letters.length; i += 1) {
      const candidate = `Team ${letters[i]}`;
      if (!this.teams.some((t) => t.name === candidate)) {
        name = candidate;
        break;
      }
    }
    const color = TEAM_PALETTE[this.teams.length % TEAM_PALETTE.length]!;
    this.teams.push({ name, color });
    this.statusNotice = null;
    this.renderActiveTab();
    this.syncState();
  }

  private addFighter(): void {
    if (this.draft.fighters.length >= MAX_FIGHTERS) {
      return;
    }
    const existingIds = new Set(this.draft.fighters.map((f) => f.id));
    let id = `custom-f${this.fighterCounter}`;
    while (existingIds.has(id)) {
      this.fighterCounter += 1;
      id = `custom-f${this.fighterCounter}`;
    }
    this.fighterCounter += 1;

    const index = this.draft.fighters.length;
    const weaponId = ARMED_WEAPON_IDS[index % ARMED_WEAPON_IDS.length]!;
    const color = FIGHTER_PALETTE[index % FIGHTER_PALETTE.length]!;

    let targetTeam = this.teams[0] ?? { name: 'Team A', color: TEAM_PALETTE[0]! };
    let minMembers = Infinity;
    for (const t of this.teams) {
      const cnt = this.draft.fighters.filter((f) => f.team === t.name).length;
      if (cnt < minMembers) {
        minMembers = cnt;
        targetTeam = t;
      }
    }

    const useTeamAccent = isTeamBattle(this.draft.fighters) || this.teams.length <= index;
    this.draft.fighters.push({
      id,
      label: `${WEAPON_SPECS[weaponId].name} ${index + 1}`.slice(0, 18),
      weaponId,
      maxHp: 150,
      radiusScale: 1,
      color,
      accentColor: useTeamAccent ? targetTeam.color : undefined,
      team: targetTeam.name
    });
    this.statusNotice = null;
    this.renderActiveTab();
    this.syncState();
  }

  private createFreshCustomDraft(): void {
    const id = `custom-${Date.now().toString(36)}-${this.draftCounter++}`;
    this.draft = {
      id,
      name: `Özel Mod #${this.draftCounter - 1}`,
      description: 'Özel takım ve arena kuralları',
      mode: 'custom',
      seed: Math.floor((this.draft.seed * 1664525 + 1013904223) % 99999),
      weaponMode: 'fixed',
      introWheel: false,
      maxDurationSec: 110,
      arena: {
        initialSize: 920,
        minSize: 380,
        gravityEnabled: false,
        shrinkArena: false,
        shrinkRate: 0
      },
      fighters: [
        {
          id: 'c-a1',
          label: 'A · Sword',
          weaponId: 'sword',
          maxHp: 150,
          radiusScale: 1,
          color: FIGHTER_PALETTE[0]!,
          accentColor: TEAM_PALETTE[0]!,
          team: 'Team A'
        },
        {
          id: 'c-a2',
          label: 'A · Bow',
          weaponId: 'bow',
          maxHp: 150,
          radiusScale: 1,
          color: FIGHTER_PALETTE[5]!,
          accentColor: TEAM_PALETTE[0]!,
          team: 'Team A'
        },
        {
          id: 'c-b1',
          label: 'B · Shield',
          weaponId: 'shield',
          maxHp: 150,
          radiusScale: 1,
          color: FIGHTER_PALETTE[3]!,
          accentColor: TEAM_PALETTE[1]!,
          team: 'Team B'
        },
        {
          id: 'c-b2',
          label: 'B · Scythe',
          weaponId: 'scythe',
          maxHp: 150,
          radiusScale: 1,
          color: FIGHTER_PALETTE[4]!,
          accentColor: TEAM_PALETTE[1]!,
          team: 'Team B'
        }
      ]
    };
    this.expandedFighterId = null;
    this.syncTeamsFromDraft();
    this.statusNotice = { kind: 'status', text: 'Yeni özel taslak oluşturuldu.' };
    this.renderScenarioOptions();
    this.renderActiveTab();
    this.syncState();
  }

  private duplicateCurrentAsCustom(): void {
    const cloned = cloneScenario(this.draft);
    cloned.id = `custom-${Date.now().toString(36)}-${this.draftCounter++}`;
    cloned.mode = 'custom';
    cloned.name = `${this.draft.name} (Kopya)`.slice(0, 32);
    this.draft = cloned;
    this.expandedFighterId = null;
    this.syncTeamsFromDraft();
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
    a.download = `${this.draft.id || 'weapon-ball-mode'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.statusNotice = { kind: 'status', text: 'Senaryo JSON olarak indirildi.' };
    this.syncState();
  }

  private makeNumberField(
    labelText: string,
    initialValue: number,
    min: number,
    max: number,
    step: number,
    onValidChange: (val: number) => void,
    disabled = false
  ): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'wb-field';
    const lbl = document.createElement('span');
    lbl.className = 'wb-field-label';
    lbl.textContent = labelText;

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'wb-input wb-mono';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initialValue);
    input.disabled = disabled;
    input.setAttribute('aria-label', labelText);
    input.addEventListener('change', () => {
      const parsed = Number(input.value);
      const clamped = Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : initialValue;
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
      if (tabId === 'roster') {
        btn.textContent = `Kadro & Takımlar (${this.draft.fighters.length})`;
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
      this.feedbackEl.className = 'wb-alert';
      this.feedbackEl.setAttribute('role', 'alert');
      this.feedbackEl.textContent = validation.error;
    } else if (this.statusNotice) {
      this.feedbackEl.hidden = false;
      this.feedbackEl.className = this.statusNotice.kind === 'error' ? 'wb-alert' : 'wb-status-msg';
      this.feedbackEl.setAttribute('role', this.statusNotice.kind === 'error' ? 'alert' : 'status');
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
    btn.className = 'wb-btn is-icon';
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.append(createIcon(icon, 16));
    btn.addEventListener('click', onClick);
    return btn;
  }
}
