import type { HpDisplayMode } from '@games/core';
import { createProceduralEmblemDataUrl } from '../render/assets';
import type { FighterConfig, ScenarioConfig, WeaponId, WeaponMode } from '../sim/types';
import { WEAPON_IDS, WEAPON_SPECS } from '../sim/weapons';

type IconName = 'play' | 'pause' | 'reset' | 'volumeOn' | 'volumeOff' | 'sliders' | 'close' | 'dice' | 'upload' | 'spark';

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
    spark: ['M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z']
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
  onApplyScenario: (scenario: ScenarioConfig) => void;
  onLiveVisualUpdate: (fighters: FighterConfig[]) => void;
}

export class WeaponBallControls {
  private readonly root: HTMLElement;
  private readonly presets: readonly ScenarioConfig[];
  private readonly callbacks: ControlsCallbacks;
  private draft: ScenarioConfig;
  private paused = false;
  private muted = false;
  private speed = 1;
  private drawerOpen = false;
  private readonly objectUrls = new Map<string, string>();

  private scenarioSelect!: HTMLSelectElement;
  private pauseBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private deckBtn!: HTMLButtonElement;
  private drawerEl!: HTMLDivElement;
  private fixedBtn!: HTMLButtonElement;
  private pickupBtn!: HTMLButtonElement;
  private wheelToggleBtn!: HTMLButtonElement;
  private seedInput!: HTMLInputElement;
  private speedButtons = new Map<number, HTMLButtonElement>();
  private fighterListEl!: HTMLDivElement;

  constructor(
    root: HTMLElement,
    presets: readonly ScenarioConfig[],
    initialScenario: ScenarioConfig,
    callbacks: ControlsCallbacks
  ) {
    this.root = root;
    this.presets = presets;
    this.callbacks = callbacks;
    this.draft = this.cloneScenario(initialScenario);
    this.render();
    this.syncState();
  }

  setScenario(scenario: ScenarioConfig): void {
    this.draft = this.cloneScenario(scenario);
    this.scenarioSelect.value = scenario.id;
    this.renderFighterEditor();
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

  dispose(): void {
    for (const url of this.objectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.objectUrls.clear();
  }

  private cloneScenario(sc: ScenarioConfig): ScenarioConfig {
    return {
      ...sc,
      arena: { ...sc.arena },
      fighters: sc.fighters.map((f) => ({ ...f }))
    };
  }

  private render(): void {
    this.root.innerHTML = '';

    // Slide-Up Control Deck
    this.drawerEl = document.createElement('div');
    this.drawerEl.className = 'wb-drawer';
    this.drawerEl.setAttribute('role', 'dialog');
    this.drawerEl.setAttribute('aria-label', 'Savaş Kontrol Paneli');

    const drawerHead = document.createElement('div');
    drawerHead.className = 'wb-drawer-head';
    const title = document.createElement('h2');
    title.className = 'wb-drawer-title';
    title.textContent = 'Kontrol Paneli';
    const closeBtn = this.makeIconBtn('close', 'Paneli Kapat', () => this.toggleDrawer(false));
    drawerHead.append(title, closeBtn);

    // Weapon Mode + Intro Wheel
    const modeSection = document.createElement('div');
    modeSection.className = 'wb-section';
    const modeLabel = document.createElement('div');
    modeLabel.className = 'wb-label';
    modeLabel.textContent = 'Silah Modu ve Başlangıç Çarkı';

    const modeRow = document.createElement('div');
    modeRow.className = 'wb-row';
    const modeSeg = document.createElement('div');
    modeSeg.className = 'wb-seg';

    this.fixedBtn = document.createElement('button');
    this.fixedBtn.type = 'button';
    this.fixedBtn.className = 'wb-btn';
    this.fixedBtn.textContent = 'Sabit (Fixed)';
    this.fixedBtn.addEventListener('click', () => this.setWeaponMode('fixed'));

    this.pickupBtn = document.createElement('button');
    this.pickupBtn.type = 'button';
    this.pickupBtn.className = 'wb-btn';
    this.pickupBtn.textContent = 'Kutu (Pickup)';
    this.pickupBtn.addEventListener('click', () => this.setWeaponMode('pickup'));

    modeSeg.append(this.fixedBtn, this.pickupBtn);

    this.wheelToggleBtn = document.createElement('button');
    this.wheelToggleBtn.type = 'button';
    this.wheelToggleBtn.className = 'wb-btn';
    this.wheelToggleBtn.textContent = 'Intro Çarkı (2.5s)';
    this.wheelToggleBtn.addEventListener('click', () => {
      this.draft.introWheel = !this.draft.introWheel;
      if (this.draft.introWheel) {
        this.draft.weaponMode = 'fixed';
      }
      this.syncState();
      this.callbacks.onApplyScenario(this.cloneScenario(this.draft));
    });

    modeRow.append(modeSeg, this.wheelToggleBtn);
    modeSection.append(modeLabel, modeRow);

    // Seed + Speed
    const simSection = document.createElement('div');
    simSection.className = 'wb-section';
    const simLabel = document.createElement('div');
    simLabel.className = 'wb-label';
    simLabel.textContent = 'Seed & Simülasyon Hızı';

    const simRow = document.createElement('div');
    simRow.className = 'wb-row';

    this.seedInput = document.createElement('input');
    this.seedInput.type = 'number';
    this.seedInput.className = 'wb-input wb-mono';
    this.seedInput.style.width = '96px';
    this.seedInput.setAttribute('aria-label', 'Deterministik Seed');
    this.seedInput.addEventListener('change', () => {
      const val = Number(this.seedInput.value);
      if (Number.isFinite(val)) {
        this.draft.seed = Math.max(0, Math.floor(val));
      }
    });

    const randomSeedBtn = this.makeIconBtn('dice', 'Rastgele Seed', () => {
      this.draft.seed = (this.draft.seed * 1664525 + 1013904223) % 99999;
      this.seedInput.value = String(this.draft.seed);
      this.callbacks.onApplyScenario(this.cloneScenario(this.draft));
    });

    const speedSeg = document.createElement('div');
    speedSeg.className = 'wb-seg';
    for (const rate of [0.5, 1, 2]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-btn wb-mono';
      btn.textContent = `${rate}×`;
      btn.addEventListener('click', () => this.callbacks.onSetSpeed(rate));
      this.speedButtons.set(rate, btn);
      speedSeg.append(btn);
    }

    simRow.append(this.seedInput, randomSeedBtn, speedSeg);
    simSection.append(simLabel, simRow);

    // Fighter Customization
    const fightersSection = document.createElement('div');
    fightersSection.className = 'wb-section';
    const fightersLabel = document.createElement('div');
    fightersLabel.className = 'wb-label';
    fightersLabel.textContent = 'Top Kişiselleştirme (Opsiyonel Avatar / Renk / HP)';

    this.fighterListEl = document.createElement('div');
    this.fighterListEl.className = 'wb-fighter-list';
    fightersSection.append(fightersLabel, this.fighterListEl);

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'wb-btn is-primary';
    applyBtn.textContent = 'Uygula ve Maçı Başlat';
    applyBtn.addEventListener('click', () => {
      this.callbacks.onApplyScenario(this.cloneScenario(this.draft));
      this.toggleDrawer(false);
    });

    this.drawerEl.append(drawerHead, modeSection, simSection, fightersSection, applyBtn);

    // Compact Bottom Safe-Dock (y = 1760..1920)
    const dock = document.createElement('div');
    dock.className = 'wb-dock';

    this.scenarioSelect = document.createElement('select');
    this.scenarioSelect.className = 'wb-select wb-scenario-select';
    this.scenarioSelect.setAttribute('aria-label', 'Senaryo seç');
    for (const preset of this.presets) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = preset.name;
      this.scenarioSelect.append(opt);
    }
    this.scenarioSelect.value = this.draft.id;
    this.scenarioSelect.addEventListener('change', () => {
      this.callbacks.onSelectScenario(this.scenarioSelect.value);
    });

    this.pauseBtn = this.makeIconBtn('pause', 'Duraklat / Devam', () => {
      this.callbacks.onTogglePause();
    });

    const resetBtn = this.makeIconBtn('reset', 'Sıfırla', () => {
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

    dock.append(this.scenarioSelect, this.pauseBtn, resetBtn, this.muteBtn, this.deckBtn);
    this.root.append(this.drawerEl, dock);

    this.renderFighterEditor();
  }

  private renderFighterEditor(): void {
    this.fighterListEl.innerHTML = '';

    for (const fighter of this.draft.fighters) {
      const card = document.createElement('div');
      card.className = 'wb-fighter-card';

      const topRow = document.createElement('div');
      topRow.className = 'wb-row';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.className = 'wb-color';
      colorInput.value = fighter.color;
      colorInput.setAttribute('aria-label', `${fighter.label} rengi`);
      colorInput.addEventListener('input', () => {
        fighter.color = colorInput.value;
        this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
      });

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'wb-input';
      nameInput.style.flex = '1 1 110px';
      nameInput.value = fighter.label;
      nameInput.maxLength = 18;
      nameInput.setAttribute('aria-label', `${fighter.label} adı`);
      nameInput.addEventListener('input', () => {
        fighter.label = nameInput.value || fighter.id;
        this.callbacks.onLiveVisualUpdate(this.draft.fighters.map((f) => ({ ...f })));
      });

      const weaponSelect = document.createElement('select');
      weaponSelect.className = 'wb-select';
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

      const hpSelect = document.createElement('select');
      hpSelect.className = 'wb-select';
      hpSelect.setAttribute('aria-label', `${fighter.label} HP stili`);
      const hpOptions: Array<{ value: '' | HpDisplayMode; label: string }> = [
        { value: '', label: 'HP: Oto' },
        { value: 'center', label: 'HP: Orta' },
        { value: 'badge', label: 'HP: Rozet' },
        { value: 'ring', label: 'HP: Halka' }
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

      topRow.append(colorInput, nameInput, weaponSelect, hpSelect);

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
      fileLabel.append(createIcon('upload', 14), document.createTextNode('Resim Yükle'), fileInput);

      const sampleBtn = document.createElement('button');
      sampleBtn.type = 'button';
      sampleBtn.className = 'wb-btn';
      sampleBtn.append(createIcon('spark', 14), document.createTextNode('Örnek Logo'));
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
      card.append(topRow, avatarRow);
      this.fighterListEl.append(card);
    }
  }

  private setWeaponMode(mode: WeaponMode): void {
    this.draft.weaponMode = mode;
    if (mode === 'pickup') {
      this.draft.introWheel = false;
    }
    this.syncState();
    this.callbacks.onApplyScenario(this.cloneScenario(this.draft));
  }

  private toggleDrawer(force?: boolean): void {
    this.drawerOpen = force ?? !this.drawerOpen;
    this.syncState();
  }

  private syncState(): void {
    this.drawerEl.classList.toggle('is-open', this.drawerOpen);
    this.deckBtn.setAttribute('aria-pressed', String(this.drawerOpen));

    this.pauseBtn.innerHTML = '';
    this.pauseBtn.append(createIcon(this.paused ? 'play' : 'pause', 16));
    this.pauseBtn.setAttribute('aria-label', this.paused ? 'Devam Et' : 'Duraklat');
    this.pauseBtn.setAttribute('aria-pressed', String(this.paused));

    this.muteBtn.innerHTML = '';
    this.muteBtn.append(createIcon(this.muted ? 'volumeOff' : 'volumeOn', 16));
    this.muteBtn.setAttribute('aria-label', this.muted ? 'Sesi Aç' : 'Sesi Kapat');
    this.muteBtn.setAttribute('aria-pressed', String(this.muted));

    this.fixedBtn.setAttribute('aria-pressed', String(this.draft.weaponMode === 'fixed'));
    this.pickupBtn.setAttribute('aria-pressed', String(this.draft.weaponMode === 'pickup'));
    this.wheelToggleBtn.setAttribute('aria-pressed', String(this.draft.introWheel));
    this.seedInput.value = String(this.draft.seed);

    for (const [rate, btn] of this.speedButtons) {
      btn.setAttribute('aria-pressed', String(this.speed === rate));
    }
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
