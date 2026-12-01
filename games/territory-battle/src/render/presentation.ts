import type { TimedEvent } from '@games/core';
import {
  ARENA_SIZE,
  ARENA_X,
  ARENA_Y,
  isUnitArenaMode,
  type BallEntity,
  type SimEvent,
  type SimState
} from '../sim';

export interface ShareItem {
  id: string;
  rawPct: number;
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { r: 243, g: 244, b: 246 };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

function toHexByte(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, '0');
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  const k = clamp01(t);
  const r = a.r + (b.r - a.r) * k;
  const g = a.g + (b.g - a.g) * k;
  const bl = a.b + (b.b - a.b) * k;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(bl)}`.toUpperCase();
}

function linearizeChannel(c255: number): number {
  const c = c255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex);
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

/**
 * Returns WCAG-friendly high-contrast ink for text placed over a solid team or sector fill.
 */
export function getContrastInk(bgHex: string): '#0B1020' | '#F3F4F6' {
  return getRelativeLuminance(bgHex) > 0.179 ? '#0B1020' : '#F3F4F6';
}

/**
 * Largest-remainder rounding so non-zero percentage shares always sum to exact 100.
 */
export function computeRoundedShares(items: readonly ShareItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (items.length === 0) {
    return out;
  }

  let total = 0;
  for (let i = 0; i < items.length; i += 1) {
    const val = Math.max(0, Number.isFinite(items[i]!.rawPct) ? items[i]!.rawPct : 0);
    total += val;
    out[items[i]!.id] = 0;
  }

  if (total <= 0) {
    return out;
  }

  const normalized = items.map((item, idx) => {
    const exact = (Math.max(0, item.rawPct) / total) * 100;
    const floorVal = Math.floor(exact);
    return {
      id: item.id,
      idx,
      floorVal,
      rem: exact - floorVal
    };
  });

  let remainder = 100;
  for (let i = 0; i < normalized.length; i += 1) {
    remainder -= normalized[i]!.floorVal;
    out[normalized[i]!.id] = normalized[i]!.floorVal;
  }

  normalized.sort((a, b) => {
    if (b.rem !== a.rem) return b.rem - a.rem;
    return a.idx - b.idx;
  });

  for (let i = 0; i < remainder && i < normalized.length; i += 1) {
    const id = normalized[i]!.id;
    out[id] = (out[id] ?? 0) + 1;
  }

  return out;
}

export interface LeadContender {
  id: string;
  score: number;
  label: string;
  color: string;
}

export class LeadTracker {
  private currentLeaderId = '';
  private pendingLeaderId = '';
  private pendingSinceSec = 0;
  private leadChanges = 0;
  private readonly marginThreshold: number;
  private readonly holdSec: number;
  private readonly minStartSec: number;

  constructor(marginThreshold = 1.5, holdSec = 0.4, minStartSec = 2.5) {
    this.marginThreshold = marginThreshold;
    this.holdSec = holdSec;
    this.minStartSec = minStartSec;
  }

  reset(initialLeaderId = ''): void {
    this.currentLeaderId = initialLeaderId;
    this.pendingLeaderId = '';
    this.pendingSinceSec = 0;
    this.leadChanges = 0;
  }

  getLeaderId(): string {
    return this.currentLeaderId;
  }

  getLeadChanges(): number {
    return this.leadChanges;
  }

  update(
    elapsedSec: number,
    contenders: readonly LeadContender[]
  ): { changed: boolean; leaderId: string; leaderLabel: string; leaderColor: string } {
    if (contenders.length === 0) {
      return { changed: false, leaderId: '', leaderLabel: '', leaderColor: '#F3F4F6' };
    }

    let top = contenders[0]!;
    for (let i = 1; i < contenders.length; i += 1) {
      if (contenders[i]!.score > top.score) {
        top = contenders[i]!;
      }
    }

    if (!this.currentLeaderId || elapsedSec < this.minStartSec) {
      this.currentLeaderId = top.id;
      this.pendingLeaderId = '';
      return {
        changed: false,
        leaderId: top.id,
        leaderLabel: top.label,
        leaderColor: top.color
      };
    }

    if (top.id === this.currentLeaderId) {
      this.pendingLeaderId = '';
      return {
        changed: false,
        leaderId: top.id,
        leaderLabel: top.label,
        leaderColor: top.color
      };
    }

    const currentEntry = contenders.find((c) => c.id === this.currentLeaderId);
    const currentScore = currentEntry ? currentEntry.score : 0;
    if (top.score - currentScore < this.marginThreshold) {
      this.pendingLeaderId = '';
      return {
        changed: false,
        leaderId: this.currentLeaderId,
        leaderLabel: currentEntry?.label ?? top.label,
        leaderColor: currentEntry?.color ?? top.color
      };
    }

    if (this.pendingLeaderId !== top.id) {
      this.pendingLeaderId = top.id;
      this.pendingSinceSec = elapsedSec;
      return {
        changed: false,
        leaderId: this.currentLeaderId,
        leaderLabel: currentEntry?.label ?? top.label,
        leaderColor: currentEntry?.color ?? top.color
      };
    }

    if (elapsedSec - this.pendingSinceSec >= this.holdSec) {
      this.currentLeaderId = top.id;
      this.pendingLeaderId = '';
      this.leadChanges += 1;
      return {
        changed: true,
        leaderId: top.id,
        leaderLabel: top.label,
        leaderColor: top.color
      };
    }

    return {
      changed: false,
      leaderId: this.currentLeaderId,
      leaderLabel: currentEntry?.label ?? top.label,
      leaderColor: currentEntry?.color ?? top.color
    };
  }
}

interface BallSquashState {
  timer: number;
  duration: number;
  angleRad: number;
  strength: number;
}

interface TurretRecoilState {
  offset: number;
  muzzleFlash: number;
}

const ARENA_CENTER_X = ARENA_X + ARENA_SIZE * 0.5;
const ARENA_CENTER_Y = ARENA_Y + ARENA_SIZE * 0.5;

export class PresentationDirector {
  private readonly leadTracker = new LeadTracker(1.5, 0.4, 2.5);
  private reducedMotion = false;

  private introTitle = '';
  private introTimer = 0;
  private readonly introDuration = 0.95;

  private hitStopSec = 0;
  private hitStopCooldown = 0;
  private slowMoTimerSec = 0;
  private slowMoScale = 1;

  private zoom = 1;
  private targetZoom = 1;
  private zoomFocusX = ARENA_CENTER_X;
  private zoomFocusY = ARENA_CENTER_Y;
  private zoomHoldTimer = 0;

  private leadBannerLabel = '';
  private leadBannerColor = '#FF4D2E';
  private leadBannerTimer = 0;
  private surgeBannerTimer = 0;
  private victoryElapsedSec = 0;

  private displayShares: Record<string, number> = {};
  private ghostShares: Record<string, number> = {};
  private ambientColor = '#FF4D2E';

  private readonly ballSquash = new Map<string, BallSquashState>();
  private readonly turretRecoil = new Map<number, TurretRecoilState>();

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.hitStopSec = 0;
      this.slowMoTimerSec = 0;
      this.slowMoScale = 1;
      this.zoom = 1;
      this.targetZoom = 1;
    }
  }

  isReducedMotion(): boolean {
    return this.reducedMotion;
  }

  reset(state: SimState, scenarioName?: string): void {
    this.introTitle = this.buildIntroHook(state, scenarioName);
    this.introTimer = this.introDuration;
    this.hitStopSec = 0;
    this.hitStopCooldown = 0;
    this.slowMoTimerSec = 0;
    this.slowMoScale = 1;
    this.zoom = 1;
    this.targetZoom = 1;
    this.zoomFocusX = ARENA_CENTER_X;
    this.zoomFocusY = ARENA_CENTER_Y;
    this.zoomHoldTimer = 0;
    this.leadBannerTimer = 0;
    this.surgeBannerTimer = 0;
    this.victoryElapsedSec = 0;
    this.ballSquash.clear();
    this.turretRecoil.clear();

    this.displayShares = {};
    this.ghostShares = {};
    for (const team of state.teams) {
      const share = state.stats[team.id]?.sharePct ?? 0;
      this.displayShares[team.id] = share;
      this.ghostShares[team.id] = share;
    }

    const firstTeam = state.teams[0];
    this.ambientColor = firstTeam?.color ?? '#FF4D2E';
    this.leadTracker.reset(firstTeam?.id ?? '');
  }

  private buildIntroHook(state: SimState, scenarioName?: string): string {
    if (state.scenarioId === 'underdog-comeback') {
      return '%12 GERİ DÖNÜŞ!';
    }
    if (state.gameMode === 'cannon-wheel') {
      return "4'LÜ ÇARK TOPÇUSU";
    }
    if (state.gameMode === 'rps-arena') {
      return 'TAŞ · KAĞIT · MAKAS';
    }
    if (state.gameMode === 'swarm-clash') {
      return state.teams.length === 2
        ? `${state.teams[0]!.label.toUpperCase()} vs ${state.teams[1]!.label.toUpperCase()}`
        : 'SÜRÜ SAVAŞI';
    }
    if (state.teams.length === 2) {
      return `${state.teams[0]!.label.toUpperCase()} vs ${state.teams[1]!.label.toUpperCase()}`;
    }
    return (scenarioName || 'BÖLGE SAVAŞI').toUpperCase();
  }

  computeSimDt(rawDt: number, speed: number): number {
    const clampedDt = Math.min(0.05, Math.max(0, rawDt));
    if (this.reducedMotion) {
      return clampedDt * speed;
    }
    if (this.hitStopSec > 0) {
      return 0;
    }
    const timeScale = this.slowMoTimerSec > 0 ? this.slowMoScale : 1;
    return clampedDt * speed * timeScale;
  }

  consumeEvents(events: readonly TimedEvent<SimEvent>[], state: SimState): void {
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i]!.payload;
      switch (ev.type) {
        case 'tile_capture': {
          // Pulse ball squash briefly when a ball flips tiles
          for (let b = 0; b < state.balls.length; b += 1) {
            const ball = state.balls[b]!;
            if (ball.teamSlot === ev.teamSlot) {
              const dx = ball.x - ev.x;
              const dy = ball.y - ev.y;
              if (dx * dx + dy * dy <= (ball.radius + 36) * (ball.radius + 36)) {
                this.ballSquash.set(ball.id, {
                  timer: 0.11,
                  duration: 0.11,
                  angleRad: Math.atan2(ball.vy, ball.vx),
                  strength: 0.18
                });
              }
            }
          }
          break;
        }
        case 'turret_salvo': {
          this.turretRecoil.set(ev.teamSlot, {
            offset: 8,
            muzzleFlash: 0.08
          });
          break;
        }
        case 'bomb_blast': {
          if (!this.reducedMotion && this.hitStopCooldown <= 0) {
            this.hitStopSec = Math.max(this.hitStopSec, 0.065);
            this.hitStopCooldown = 1.1;
            this.triggerZoom(1.045, ev.x, ev.y, 0.14);
          }
          break;
        }
        case 'core_hit': {
          if (!this.reducedMotion && this.hitStopCooldown <= 0) {
            this.hitStopSec = Math.max(this.hitStopSec, 0.075);
            this.hitStopCooldown = 0.9;
            this.triggerZoom(1.05, ev.x, ev.y, 0.16);
          }
          break;
        }
        case 'core_destroyed': {
          if (!this.reducedMotion) {
            this.hitStopSec = Math.max(this.hitStopSec, 0.15);
            this.slowMoTimerSec = Math.max(this.slowMoTimerSec, 0.55);
            this.slowMoScale = 0.25;
            this.triggerZoom(1.16, ev.x, ev.y, 0.45);
          }
          break;
        }
        case 'endgame_surge': {
          this.surgeBannerTimer = 1.15;
          break;
        }
        case 'match_end': {
          if (!this.reducedMotion) {
            this.hitStopSec = Math.max(this.hitStopSec, 0.16);
            this.slowMoTimerSec = Math.max(this.slowMoTimerSec, 0.65);
            this.slowMoScale = 0.24;
            this.triggerZoom(1.12, ARENA_CENTER_X, ARENA_CENTER_Y, 0.55);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  private triggerZoom(zoom: number, fx: number, fy: number, holdSec: number): void {
    if (zoom >= this.targetZoom) {
      this.targetZoom = zoom;
      this.zoomFocusX = ARENA_CENTER_X + (fx - ARENA_CENTER_X) * 0.45;
      this.zoomFocusY = ARENA_CENTER_Y + (fy - ARENA_CENTER_Y) * 0.45;
      this.zoomHoldTimer = Math.max(this.zoomHoldTimer, holdSec);
    }
  }

  update(
    realDt: number,
    state: SimState
  ): { leadChanged: boolean; leaderLabel?: string; leaderColor?: string } {
    const dt = Math.min(0.05, Math.max(0, realDt));

    if (this.hitStopCooldown > 0) {
      this.hitStopCooldown = Math.max(0, this.hitStopCooldown - dt);
    }
    if (this.hitStopSec > 0) {
      this.hitStopSec = Math.max(0, this.hitStopSec - dt);
    } else if (this.slowMoTimerSec > 0) {
      this.slowMoTimerSec = Math.max(0, this.slowMoTimerSec - dt);
      if (this.slowMoTimerSec === 0) {
        this.slowMoScale = 1;
      }
    }

    if (this.introTimer > 0) {
      this.introTimer = Math.max(0, this.introTimer - dt);
    }
    if (this.leadBannerTimer > 0) {
      this.leadBannerTimer = Math.max(0, this.leadBannerTimer - dt);
    }
    if (this.surgeBannerTimer > 0) {
      this.surgeBannerTimer = Math.max(0, this.surgeBannerTimer - dt);
    }
    if (state.phase === 'finished') {
      this.victoryElapsedSec += dt;
    }

    // Camera zoom interpolation
    if (this.reducedMotion) {
      this.zoom = 1;
      this.targetZoom = 1;
    } else {
      if (this.zoomHoldTimer > 0) {
        this.zoomHoldTimer = Math.max(0, this.zoomHoldTimer - dt);
        if (this.zoomHoldTimer === 0) {
          this.targetZoom = 1;
        }
      }
      const rate = this.targetZoom > this.zoom ? 18 : 6.5;
      this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * rate);
      if (Math.abs(this.zoom - 1) < 0.001 && this.targetZoom === 1) {
        this.zoom = 1;
      }
    }

    // Smooth shares & ghost bar decay
    const shareAlpha = Math.min(1, dt * 11);
    const ghostAlpha = Math.min(1, dt * 3.2);
    for (const team of state.teams) {
      const target = isUnitArenaMode(state.gameMode)
        ? ((state.stats[team.id]?.unitCount ?? 0) / Math.max(1, state.rpsUnits.length)) * 100
        : state.stats[team.id]?.sharePct ?? 0;

      const cur = this.displayShares[team.id] ?? target;
      const next = cur + (target - cur) * shareAlpha;
      this.displayShares[team.id] = next;

      const curGhost = this.ghostShares[team.id] ?? target;
      this.ghostShares[team.id] =
        curGhost < next ? next : curGhost + (next - curGhost) * ghostAlpha;
    }

    // Lead tracking
    const contenders: LeadContender[] = state.teams.map((t) => {
      const st = state.stats[t.id];
      const score = isUnitArenaMode(state.gameMode)
        ? ((st?.unitCount ?? 0) / Math.max(1, state.rpsUnits.length)) * 100
        : st?.sharePct ?? 0;
      return { id: t.id, score, label: t.label, color: t.color };
    });

    const leadRes = this.leadTracker.update(state.elapsedSec, contenders);
    this.ambientColor = mixHex(this.ambientColor, leadRes.leaderColor, Math.min(1, dt * 3.5));

    if (leadRes.changed && state.phase === 'running') {
      this.leadBannerLabel = leadRes.leaderLabel;
      this.leadBannerColor = leadRes.leaderColor;
      this.leadBannerTimer = 1.0;
    }

    // Decay actor squash & turret recoil
    for (const [id, sq] of this.ballSquash) {
      sq.timer -= dt;
      if (sq.timer <= 0) {
        this.ballSquash.delete(id);
      }
    }
    for (const [slot, rec] of this.turretRecoil) {
      rec.offset = Math.max(0, rec.offset - dt * 55);
      rec.muzzleFlash = Math.max(0, rec.muzzleFlash - dt);
      if (rec.offset <= 0.05 && rec.muzzleFlash <= 0) {
        this.turretRecoil.delete(slot);
      }
    }

    return {
      leadChanged: leadRes.changed && state.phase === 'running',
      leaderLabel: leadRes.leaderLabel,
      leaderColor: leadRes.leaderColor
    };
  }

  getCameraTransform(): { zoom: number; focusX: number; focusY: number } {
    return { zoom: this.zoom, focusX: this.zoomFocusX, focusY: this.zoomFocusY };
  }

  getIntroState(): { active: boolean; title: string; alpha: number; scale: number } {
    if (this.introTimer <= 0) {
      return { active: false, title: '', alpha: 0, scale: 1 };
    }
    const elapsed = this.introDuration - this.introTimer;
    const enterT = clamp01(elapsed / 0.22);
    const exitT = clamp01(this.introTimer / 0.24);
    return {
      active: true,
      title: this.introTitle,
      alpha: Math.min(1, exitT),
      scale: this.reducedMotion ? 1 : 0.85 + 0.15 * easeOutBack(enterT)
    };
  }

  getLeadBanner(): { active: boolean; label: string; color: string; alpha: number; scale: number } {
    if (this.leadBannerTimer <= 0) {
      return { active: false, label: '', color: '#FF4D2E', alpha: 0, scale: 1 };
    }
    const elapsed = 1.0 - this.leadBannerTimer;
    const enter = clamp01(elapsed / 0.18);
    const exit = clamp01(this.leadBannerTimer / 0.22);
    return {
      active: true,
      label: this.leadBannerLabel,
      color: this.leadBannerColor,
      alpha: exit,
      scale: this.reducedMotion ? 1 : 0.88 + 0.12 * easeOutBack(enter)
    };
  }

  getSurgeBanner(): { active: boolean; alpha: number } {
    if (this.surgeBannerTimer <= 0) {
      return { active: false, alpha: 0 };
    }
    return {
      active: true,
      alpha: clamp01(this.surgeBannerTimer / 0.3)
    };
  }

  getDisplayShare(id: string): number {
    return this.displayShares[id] ?? 0;
  }

  getGhostShare(id: string): number {
    return this.ghostShares[id] ?? 0;
  }

  getLeaderId(): string {
    return this.leadTracker.getLeaderId();
  }

  getLeadChanges(): number {
    return this.leadTracker.getLeadChanges();
  }

  getAmbientColor(): string {
    return this.ambientColor;
  }

  getBallSquash(ball: BallEntity): { scaleX: number; scaleY: number; angleRad: number } {
    if (this.reducedMotion) {
      return { scaleX: 1, scaleY: 1, angleRad: 0 };
    }
    const active = this.ballSquash.get(ball.id);
    if (active && active.timer > 0) {
      const t = clamp01(active.timer / active.duration);
      const impact = Math.sin(t * Math.PI) * active.strength;
      return {
        scaleX: 1 - impact * 0.75,
        scaleY: 1 + impact,
        angleRad: active.angleRad
      };
    }
    const speed = Math.hypot(ball.vx, ball.vy);
    const stretch = Math.min(0.14, (speed / 700) * 0.08);
    return {
      scaleX: 1 + stretch,
      scaleY: 1 / (1 + stretch),
      angleRad: Math.atan2(ball.vy, ball.vx)
    };
  }

  getTurretRecoil(slot: number): { offset: number; muzzleFlash: number } {
    return this.turretRecoil.get(slot) ?? { offset: 0, muzzleFlash: 0 };
  }

  getVictoryProgress(): { cardScale: number; dimAlpha: number; countFrac: number } {
    if (this.reducedMotion) {
      return { cardScale: 1, dimAlpha: 0.56, countFrac: 1 };
    }
    const t = this.victoryElapsedSec;
    return {
      dimAlpha: 0.58 * easeOutCubic(clamp01(t / 0.35)),
      cardScale: 0.84 + 0.16 * easeOutBack(clamp01((t - 0.08) / 0.38)),
      countFrac: easeOutCubic(clamp01((t - 0.22) / 0.55))
    };
  }
}
