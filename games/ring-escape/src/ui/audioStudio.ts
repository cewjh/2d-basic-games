import {
  SUPPORTED_AUDIO_ACCEPT,
  type CustomAudioPlaybackMode,
  type CustomAudioTrackConfig,
  type StoredAudioTrackMeta
} from '@games/audio';

export interface AudioStudioNotice {
  kind: 'status' | 'error';
  text: string;
}

export interface AudioStudioCallbacks {
  onSelectTrack: (trackId: string | undefined) => void;
  onUploadFile: (file: File) => void;
  onUpdateConfig: (trackId: string, config: CustomAudioTrackConfig) => void;
  onPreviewTrack: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
}

function createAudioIcon(kind: 'upload' | 'play' | 'trash', size = 14): SVGSVGElement {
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

  const paths: Record<'upload' | 'play' | 'trash', string[]> = {
    upload: [
      'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
      'M17 8l-5-5-5 5',
      'M12 3v12'
    ],
    play: ['M6 4l14 8-14 8V4z'],
    trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6', 'M14 11v6']
  };

  for (const d of paths[kind]) {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function formatTimeSec(sec: number): string {
  const safe = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  const totalTenths = Math.round(safe * 10);
  const mins = Math.floor(totalTenths / 600);
  const remTenths = totalTenths % 600;
  const whole = Math.floor(remTenths / 10);
  const tenths = remTenths % 10;
  return `${mins}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export class AudioStudioPanel {
  readonly element: HTMLDivElement;

  private readonly callbacks: AudioStudioCallbacks;
  private tracks: StoredAudioTrackMeta[] = [];
  private selectedTrackId: string | undefined;
  private busy = false;
  private busyText = '';
  private notice: AudioStudioNotice | null = null;

  private readonly metaPill: HTMLSpanElement;
  private readonly trackSelect: HTMLSelectElement;
  private readonly fileInput: HTMLInputElement;
  private readonly uploadLabel: HTMLLabelElement;
  private readonly deleteBtn: HTMLButtonElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly cardEl: HTMLDivElement;
  private readonly waveWrap: HTMLDivElement;
  private readonly waveCanvas: HTMLCanvasElement;
  private readonly onsetModeBtn: HTMLButtonElement;
  private readonly flowModeBtn: HTMLButtonElement;
  private readonly trimStartInput: HTMLInputElement;
  private readonly trimStartVal: HTMLSpanElement;
  private readonly trimEndInput: HTMLInputElement;
  private readonly trimEndVal: HTMLSpanElement;
  private readonly paramLabel: HTMLSpanElement;
  private readonly paramVal: HTMLSpanElement;
  private readonly paramInput: HTMLInputElement;
  private readonly previewBtn: HTMLButtonElement;
  private resizeObserver: ResizeObserver | null = null;

  constructor(callbacks: AudioStudioCallbacks) {
    this.callbacks = callbacks;

    this.element = document.createElement('div');
    this.element.className = 're-section re-audio-section';

    const header = document.createElement('div');
    header.className = 're-label';
    const title = document.createElement('span');
    title.textContent = 'Özel Müzik (MP3)';
    this.metaPill = document.createElement('span');
    this.metaPill.className = 're-pill-count re-audio-meta';
    this.metaPill.hidden = true;
    header.append(title, this.metaPill);

    const strip = document.createElement('div');
    strip.className = 're-audio-strip';

    this.trackSelect = document.createElement('select');
    this.trackSelect.className = 're-select re-audio-select';
    this.trackSelect.setAttribute('aria-label', 'Özel müzik seç');
    this.trackSelect.addEventListener('change', () => {
      const nextId = this.trackSelect.value || undefined;
      this.selectedTrackId = nextId;
      this.notice = null;
      this.renderView();
      this.callbacks.onSelectTrack(nextId);
    });

    this.uploadLabel = document.createElement('label');
    this.uploadLabel.className = 're-file-label re-audio-upload';
    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = SUPPORTED_AUDIO_ACCEPT;
    this.fileInput.setAttribute('aria-label', 'Özel ses dosyası yükle');
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (!file) {
        return;
      }
      this.callbacks.onUploadFile(file);
      this.fileInput.value = '';
    });
    this.uploadLabel.append(
      createAudioIcon('upload', 14),
      document.createTextNode('MP3 / Ses Ekle'),
      this.fileInput
    );

    this.deleteBtn = document.createElement('button');
    this.deleteBtn.type = 'button';
    this.deleteBtn.className = 're-btn is-icon';
    this.deleteBtn.setAttribute('aria-label', 'Seçili sesi sil');
    this.deleteBtn.title = 'Seçili sesi sil';
    this.deleteBtn.hidden = true;
    this.deleteBtn.append(createAudioIcon('trash', 15));
    this.deleteBtn.addEventListener('click', () => {
      if (!this.selectedTrackId || this.busy) {
        return;
      }
      this.callbacks.onDeleteTrack(this.selectedTrackId);
    });

    strip.append(this.trackSelect, this.uploadLabel, this.deleteBtn);

    this.bannerEl = document.createElement('div');
    this.bannerEl.hidden = true;

    // Studio Card (shown only when a custom track is active)
    this.cardEl = document.createElement('div');
    this.cardEl.className = 're-audio-card';
    this.cardEl.hidden = true;

    this.waveWrap = document.createElement('div');
    this.waveWrap.className = 're-audio-wave-wrap';
    this.waveCanvas = document.createElement('canvas');
    this.waveCanvas.className = 're-audio-wave';
    this.waveCanvas.setAttribute('aria-label', 'Ses dalga formu');
    this.waveWrap.append(this.waveCanvas);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.redrawWaveform();
      });
      this.resizeObserver.observe(this.waveWrap);
    }

    const modeSeg = document.createElement('div');
    modeSeg.className = 're-seg';
    modeSeg.setAttribute('role', 'group');
    modeSeg.setAttribute('aria-label', 'Sekme ses modu');

    this.onsetModeBtn = document.createElement('button');
    this.onsetModeBtn.type = 'button';
    this.onsetModeBtn.className = 're-btn';
    this.onsetModeBtn.textContent = 'Vuruş Dilimi';
    this.onsetModeBtn.addEventListener('click', () => this.handleModeChange('onset'));

    this.flowModeBtn = document.createElement('button');
    this.flowModeBtn.type = 'button';
    this.flowModeBtn.className = 're-btn';
    this.flowModeBtn.textContent = 'Akış Kapısı';
    this.flowModeBtn.addEventListener('click', () => this.handleModeChange('flow'));

    modeSeg.append(this.onsetModeBtn, this.flowModeBtn);

    // Trim sliders
    const trimGrid = document.createElement('div');
    trimGrid.className = 're-grid-2';

    const startField = document.createElement('div');
    startField.className = 're-field';
    const startHead = document.createElement('div');
    startHead.className = 're-audio-slider-head';
    const startLbl = document.createElement('span');
    startLbl.textContent = 'Başlangıç';
    this.trimStartVal = document.createElement('span');
    this.trimStartVal.className = 're-audio-slider-val re-mono';
    startHead.append(startLbl, this.trimStartVal);
    this.trimStartInput = document.createElement('input');
    this.trimStartInput.type = 'range';
    this.trimStartInput.className = 're-range';
    this.trimStartInput.setAttribute('aria-label', 'Başlangıç zamanı');
    this.trimStartInput.addEventListener('input', () => this.handleTrimChange('start'));
    startField.append(startHead, this.trimStartInput);

    const endField = document.createElement('div');
    endField.className = 're-field';
    const endHead = document.createElement('div');
    endHead.className = 're-audio-slider-head';
    const endLbl = document.createElement('span');
    endLbl.textContent = 'Bitiş';
    this.trimEndVal = document.createElement('span');
    this.trimEndVal.className = 're-audio-slider-val re-mono';
    endHead.append(endLbl, this.trimEndVal);
    this.trimEndInput = document.createElement('input');
    this.trimEndInput.type = 'range';
    this.trimEndInput.className = 're-range';
    this.trimEndInput.setAttribute('aria-label', 'Bitiş zamanı');
    this.trimEndInput.addEventListener('input', () => this.handleTrimChange('end'));
    endField.append(endHead, this.trimEndInput);

    trimGrid.append(startField, endField);

    // Dynamic parameter + Preview button
    const paramRow = document.createElement('div');
    paramRow.className = 're-audio-param-row';

    const paramField = document.createElement('div');
    paramField.className = 're-field';
    const paramHead = document.createElement('div');
    paramHead.className = 're-audio-slider-head';
    this.paramLabel = document.createElement('span');
    this.paramVal = document.createElement('span');
    this.paramVal.className = 're-audio-slider-val re-mono';
    paramHead.append(this.paramLabel, this.paramVal);
    this.paramInput = document.createElement('input');
    this.paramInput.type = 'range';
    this.paramInput.className = 're-range';
    this.paramInput.addEventListener('input', () => this.handleParamChange());
    paramField.append(paramHead, this.paramInput);

    this.previewBtn = document.createElement('button');
    this.previewBtn.type = 'button';
    this.previewBtn.className = 're-btn';
    this.previewBtn.append(createAudioIcon('play', 14), document.createTextNode('Önizle'));
    this.previewBtn.addEventListener('click', () => {
      if (!this.selectedTrackId || this.busy) {
        return;
      }
      this.callbacks.onPreviewTrack(this.selectedTrackId);
    });

    paramRow.append(paramField, this.previewBtn);
    this.cardEl.append(this.waveWrap, modeSeg, trimGrid, paramRow);

    this.element.append(header, strip, this.bannerEl, this.cardEl);
    this.renderTrackOptions();
    this.renderView();
  }

  setTracks(tracks: readonly StoredAudioTrackMeta[], selectedTrackId?: string): void {
    this.tracks = tracks.map((t) => ({
      ...t,
      peaks: [...t.peaks],
      onsetsSec: [...t.onsetsSec],
      config: { ...t.config }
    }));
    if (selectedTrackId !== undefined) {
      this.selectedTrackId = selectedTrackId || undefined;
    } else if (this.selectedTrackId && !this.tracks.some((t) => t.id === this.selectedTrackId)) {
      this.selectedTrackId = undefined;
    }
    this.renderTrackOptions();
    this.renderView();
  }

  setSelectedTrackId(trackId: string | undefined): void {
    this.selectedTrackId = trackId || undefined;
    this.renderTrackOptions();
    this.renderView();
  }

  setBusy(busy: boolean, statusText = ''): void {
    this.busy = busy;
    this.busyText = statusText;
    this.trackSelect.disabled = busy;
    this.fileInput.disabled = busy;
    this.deleteBtn.disabled = busy || !this.getSelectedTrack();
    this.previewBtn.disabled = busy || !this.getSelectedTrack();
    this.renderView();
  }

  setNotice(notice: AudioStudioNotice | null): void {
    this.notice = notice;
    this.renderView();
  }

  dispose(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  redrawWaveform(): void {
    const track = this.getSelectedTrack();
    if (!track) {
      return;
    }

    const rect = this.waveWrap.getBoundingClientRect();
    const cssWidth = Math.floor(rect.width);
    const cssHeight = Math.floor(rect.height);
    if (cssWidth <= 0 || cssHeight <= 0) {
      return;
    }

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const pixelW = Math.max(1, Math.round(cssWidth * dpr));
    const pixelH = Math.max(1, Math.round(cssHeight * dpr));
    if (this.waveCanvas.width !== pixelW || this.waveCanvas.height !== pixelH) {
      this.waveCanvas.width = pixelW;
      this.waveCanvas.height = pixelH;
    }

    const ctx = this.waveCanvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const bgSurface = styles.getPropertyValue('--bg-surface').trim() || 'rgb(20, 22, 27)';
    const borderSubtle = styles.getPropertyValue('--border-subtle').trim() || 'rgb(46, 51, 66)';
    const borderStrong = styles.getPropertyValue('--border-strong').trim() || 'rgb(60, 66, 84)';
    const accentPrimary = styles.getPropertyValue('--accent-primary').trim() || 'rgb(255, 77, 46)';
    const accentTint =
      styles.getPropertyValue('--accent-primary-tint').trim() || 'rgba(255, 77, 46, 0.16)';
    const accentTelemetry =
      styles.getPropertyValue('--accent-telemetry').trim() || 'rgb(245, 158, 11)';

    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = bgSurface;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    const dur = Math.max(0.05, track.durationSec);
    const startFrac = Math.max(0, Math.min(1, track.config.trimStartSec / dur));
    const endFrac = Math.max(startFrac, Math.min(1, track.config.trimEndSec / dur));
    const startX = startFrac * cssWidth;
    const endX = endFrac * cssWidth;

    // Active trim window tint
    ctx.fillStyle = accentTint;
    ctx.fillRect(startX, 0, Math.max(2, endX - startX), cssHeight);

    // Center baseline
    const midY = cssHeight / 2;
    ctx.strokeStyle = borderSubtle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(cssWidth, midY);
    ctx.stroke();

    // Waveform peak bars
    const peaks = track.peaks;
    const barCount = Math.max(1, peaks.length);
    const step = cssWidth / barCount;
    const barW = Math.max(1.2, step * 0.64);
    const maxBarH = cssHeight - 12;

    for (let i = 0; i < barCount; i += 1) {
      const amp = Math.max(0.05, Math.min(1, peaks[i] ?? 0));
      const x = i * step + (step - barW) * 0.5;
      const frac = (i + 0.5) / barCount;
      const inWindow = frac >= startFrac && frac <= endFrac;
      const h = Math.max(2, amp * maxBarH);

      ctx.fillStyle = inWindow ? accentPrimary : borderStrong;
      ctx.fillRect(x, midY - h * 0.5, barW, h);
    }

    // Detected onset ticks
    ctx.strokeStyle = accentTelemetry;
    ctx.lineWidth = 1.25;
    for (const sec of track.onsetsSec) {
      if (sec < track.config.trimStartSec || sec > track.config.trimEndSec) {
        continue;
      }
      const x = Math.round((sec / dur) * cssWidth) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 2);
      ctx.lineTo(x, 10);
      ctx.moveTo(x, cssHeight - 10);
      ctx.lineTo(x, cssHeight - 2);
      ctx.stroke();
    }

    // Trim window boundary handles
    ctx.strokeStyle = accentPrimary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.max(1, startX), 0);
    ctx.lineTo(Math.max(1, startX), cssHeight);
    ctx.moveTo(Math.min(cssWidth - 1, endX), 0);
    ctx.lineTo(Math.min(cssWidth - 1, endX), cssHeight);
    ctx.stroke();

    ctx.restore();
  }

  private getSelectedTrack(): StoredAudioTrackMeta | undefined {
    if (!this.selectedTrackId) {
      return undefined;
    }
    return this.tracks.find((t) => t.id === this.selectedTrackId);
  }

  private getMinClipSec(durationSec: number): number {
    return Math.min(1.5, Math.max(0.2, durationSec * 0.5));
  }

  private renderTrackOptions(): void {
    this.trackSelect.innerHTML = '';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = 'Yerleşik Melodi';
    this.trackSelect.append(defaultOpt);

    for (const track of this.tracks) {
      const opt = document.createElement('option');
      opt.value = track.id;
      opt.textContent = track.name;
      this.trackSelect.append(opt);
    }

    const exists =
      Boolean(this.selectedTrackId) && this.tracks.some((t) => t.id === this.selectedTrackId);
    this.trackSelect.value = exists ? this.selectedTrackId! : '';
  }

  private renderView(): void {
    if (this.busy && this.busyText) {
      this.bannerEl.hidden = false;
      this.bannerEl.className = 're-status-msg';
      this.bannerEl.setAttribute('role', 'status');
      this.bannerEl.textContent = this.busyText;
    } else if (this.notice) {
      this.bannerEl.hidden = false;
      this.bannerEl.className = this.notice.kind === 'error' ? 're-alert' : 're-status-msg';
      this.bannerEl.setAttribute('role', this.notice.kind === 'error' ? 'alert' : 'status');
      this.bannerEl.textContent = this.notice.text;
    } else {
      this.bannerEl.hidden = true;
      this.bannerEl.textContent = '';
    }

    const track = this.getSelectedTrack();
    this.deleteBtn.hidden = !track;
    this.deleteBtn.disabled = this.busy || !track;

    if (!track) {
      this.metaPill.hidden = true;
      this.cardEl.hidden = true;
      return;
    }

    const dur = Math.max(0.2, track.durationSec);
    const activeOnsets = track.onsetsSec.filter(
      (s) => s >= track.config.trimStartSec && s <= track.config.trimEndSec
    ).length;

    this.metaPill.hidden = false;
    this.metaPill.textContent = `${activeOnsets || track.onsetsSec.length} vuruş · ${formatTimeSec(dur)}`;
    this.cardEl.hidden = false;

    this.onsetModeBtn.setAttribute('aria-pressed', String(track.config.mode === 'onset'));
    this.flowModeBtn.setAttribute('aria-pressed', String(track.config.mode === 'flow'));

    const minClip = this.getMinClipSec(dur);
    const maxStart = Math.max(0, Number((dur - minClip).toFixed(1)));
    this.trimStartInput.min = '0';
    this.trimStartInput.max = String(maxStart);
    this.trimStartInput.step = '0.1';
    this.trimStartInput.value = String(Number(track.config.trimStartSec.toFixed(1)));
    this.trimStartVal.textContent = formatTimeSec(track.config.trimStartSec);

    this.trimEndInput.min = String(Number(minClip.toFixed(1)));
    this.trimEndInput.max = String(Number(dur.toFixed(1)));
    this.trimEndInput.step = '0.1';
    this.trimEndInput.value = String(Number(track.config.trimEndSec.toFixed(1)));
    this.trimEndVal.textContent = formatTimeSec(track.config.trimEndSec);

    if (track.config.mode === 'onset') {
      this.paramLabel.textContent = 'Hassasiyet';
      this.paramInput.setAttribute('aria-label', 'Vuruş hassasiyeti');
      this.paramInput.min = '0.15';
      this.paramInput.max = '0.95';
      this.paramInput.step = '0.05';
      this.paramInput.value = String(Number(track.config.sensitivity.toFixed(2)));
      this.paramVal.textContent = `%${Math.round(track.config.sensitivity * 100)}`;
    } else {
      this.paramLabel.textContent = 'Adım Süresi';
      this.paramInput.setAttribute('aria-label', 'Akış adım süresi');
      this.paramInput.min = '120';
      this.paramInput.max = '420';
      this.paramInput.step = '10';
      this.paramInput.value = String(Math.round(track.config.flowStepMs));
      this.paramVal.textContent = `${Math.round(track.config.flowStepMs)} ms`;
    }

    this.previewBtn.disabled = this.busy;

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => this.redrawWaveform());
    } else {
      this.redrawWaveform();
    }
  }

  private handleModeChange(mode: CustomAudioPlaybackMode): void {
    const track = this.getSelectedTrack();
    if (!track || track.config.mode === mode) {
      return;
    }
    const nextConfig: CustomAudioTrackConfig = {
      ...track.config,
      mode
    };
    track.config = nextConfig;
    this.renderView();
    this.callbacks.onUpdateConfig(track.id, nextConfig);
  }

  private handleTrimChange(edge: 'start' | 'end'): void {
    const track = this.getSelectedTrack();
    if (!track) {
      return;
    }

    const dur = Math.max(0.2, track.durationSec);
    const minClip = this.getMinClipSec(dur);
    let trimStartSec = track.config.trimStartSec;
    let trimEndSec = track.config.trimEndSec;

    if (edge === 'start') {
      const rawStart = Number(this.trimStartInput.value);
      trimStartSec = Math.max(0, Math.min(dur - minClip, Number.isFinite(rawStart) ? rawStart : 0));
      if (trimStartSec > trimEndSec - minClip) {
        trimEndSec = Math.min(dur, Number((trimStartSec + minClip).toFixed(1)));
      }
    } else {
      const rawEnd = Number(this.trimEndInput.value);
      trimEndSec = Math.max(minClip, Math.min(dur, Number.isFinite(rawEnd) ? rawEnd : dur));
      if (trimEndSec < trimStartSec + minClip) {
        trimStartSec = Math.max(0, Number((trimEndSec - minClip).toFixed(1)));
      }
    }

    const nextConfig: CustomAudioTrackConfig = {
      ...track.config,
      trimStartSec: Number(trimStartSec.toFixed(1)),
      trimEndSec: Number(trimEndSec.toFixed(1))
    };
    track.config = nextConfig;
    this.renderView();
    this.callbacks.onUpdateConfig(track.id, nextConfig);
  }

  private handleParamChange(): void {
    const track = this.getSelectedTrack();
    if (!track) {
      return;
    }

    const raw = Number(this.paramInput.value);
    const nextConfig: CustomAudioTrackConfig = { ...track.config };
    if (track.config.mode === 'onset') {
      nextConfig.sensitivity = Math.max(0.15, Math.min(0.95, Number.isFinite(raw) ? raw : 0.6));
    } else {
      nextConfig.flowStepMs = Math.round(
        Math.max(120, Math.min(420, Number.isFinite(raw) ? raw : 240))
      );
    }

    track.config = nextConfig;
    this.renderView();
    this.callbacks.onUpdateConfig(track.id, nextConfig);
  }
}
