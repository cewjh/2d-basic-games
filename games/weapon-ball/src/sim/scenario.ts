import type { HpDisplayMode } from '@games/core';
import type { ArenaConfig, FighterConfig, GameMode, ScenarioConfig, WeaponId, WeaponMode } from './types';
import { WEAPON_IDS } from './weapons';

export const MIN_FIGHTERS = 2;
export const MAX_FIGHTERS = 12;
export const MIN_HP = 20;
export const MAX_HP = 2000;
export const MIN_RADIUS_SCALE = 0.7;
export const MAX_RADIUS_SCALE = 2.0;
export const MIN_ARENA_SIZE = 380;
export const MIN_INITIAL_ARENA_SIZE = 420;
export const MAX_ARENA_SIZE = 960;
export const MIN_SHRINK_RATE = 0;
export const MAX_SHRINK_RATE = 40;
export const MIN_DURATION_SEC = 15;
export const MAX_DURATION_SEC = 300;

export const TEAM_PALETTE: readonly string[] = [
  '#FF4D2E',
  '#06B6D4',
  '#10B981',
  '#F59E0B',
  '#A855F7',
  '#EC4899'
];

export const FIGHTER_PALETTE: readonly string[] = [
  '#FF6464',
  '#22C55E',
  '#06B6D4',
  '#D97706',
  '#A855F7',
  '#EAB308',
  '#3B82F6',
  '#EC4899',
  '#14B8A6',
  '#F97316',
  '#84CC16',
  '#CBD5E1'
];

const VALID_MODES = new Set<GameMode>(['1v1', 'battle-royale', 'teamfight', 'boss-raid', 'custom']);
const VALID_WEAPON_MODES = new Set<WeaponMode>(['fixed', 'pickup']);
const VALID_WEAPONS = new Set<WeaponId>(WEAPON_IDS);
const VALID_HP_DISPLAY = new Set<HpDisplayMode>(['center', 'badge', 'ring']);

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, n));
}

function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1]!;
    const g = trimmed[2]!;
    const b = trimmed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function resolveTeamKey(fighter: { id?: string; team?: string }): string {
  const trimmed = fighter.team?.trim();
  if (trimmed && trimmed.length > 0) {
    return trimmed;
  }
  return fighter.id?.trim() || 'Team';
}

export function cloneScenario(scenario: ScenarioConfig): ScenarioConfig {
  return {
    ...scenario,
    arena: { ...scenario.arena },
    fighters: scenario.fighters.map((f) => ({ ...f }))
  };
}

export function isTeamBattle(fighters: readonly { id?: string; team?: string }[]): boolean {
  const counts = new Map<string, number>();
  for (const fighter of fighters) {
    const teamKey = resolveTeamKey(fighter);
    const next = (counts.get(teamKey) ?? 0) + 1;
    if (next >= 2) {
      return true;
    }
    counts.set(teamKey, next);
  }
  return false;
}

export function countDistinctTeams(fighters: readonly { id?: string; team?: string }[]): number {
  const teams = new Set<string>();
  for (const fighter of fighters) {
    teams.add(resolveTeamKey(fighter));
  }
  return teams.size;
}

export function resolveTeamColorMap(
  fighters: readonly { id?: string; team?: string; accentColor?: string }[]
): Map<string, string> {
  const map = new Map<string, string>();
  const orderedTeams: string[] = [];

  for (const fighter of fighters) {
    const key = resolveTeamKey(fighter);
    if (!orderedTeams.includes(key)) {
      orderedTeams.push(key);
    }
    if (!map.has(key) && fighter.accentColor) {
      map.set(key, normalizeHexColor(fighter.accentColor, TEAM_PALETTE[0]!));
    }
  }

  for (let i = 0; i < orderedTeams.length; i += 1) {
    const key = orderedTeams[i]!;
    if (!map.has(key)) {
      map.set(key, TEAM_PALETTE[i % TEAM_PALETTE.length]!);
    }
  }

  return map;
}

export type ScenarioValidationResult =
  | { ok: true; scenario: ScenarioConfig }
  | { ok: false; error: string };

export function normalizeScenario(raw: unknown): ScenarioValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Geçersiz senaryo formatı.' };
  }

  const input = raw as Record<string, unknown>;
  if (!Array.isArray(input.fighters)) {
    return { ok: false, error: 'Savaşçı listesi bulunamadı.' };
  }

  if (input.fighters.length < MIN_FIGHTERS || input.fighters.length > MAX_FIGHTERS) {
    return {
      ok: false,
      error: `Savaşçı sayısı ${MIN_FIGHTERS} ile ${MAX_FIGHTERS} arasında olmalı.`
    };
  }

  const rawArena =
    input.arena && typeof input.arena === 'object' ? (input.arena as Record<string, unknown>) : {};
  const initialSize = Math.round(
    clampNumber(rawArena.initialSize, 920, MIN_INITIAL_ARENA_SIZE, MAX_ARENA_SIZE)
  );
  const minSize = Math.round(clampNumber(rawArena.minSize, MIN_ARENA_SIZE, MIN_ARENA_SIZE, initialSize));
  const shrinkArena = Boolean(rawArena.shrinkArena);
  const shrinkRate = Number(
    clampNumber(rawArena.shrinkRate, shrinkArena ? 8 : 0, MIN_SHRINK_RATE, MAX_SHRINK_RATE).toFixed(1)
  );

  const arena: ArenaConfig = {
    initialSize,
    minSize,
    gravityEnabled: Boolean(rawArena.gravityEnabled),
    shrinkArena,
    shrinkRate
  };

  const usedIds = new Set<string>();
  const fighters: FighterConfig[] = [];

  for (let i = 0; i < input.fighters.length; i += 1) {
    const rawFighter = input.fighters[i];
    if (!rawFighter || typeof rawFighter !== 'object') {
      return { ok: false, error: `Savaşçı #${i + 1} geçersiz.` };
    }
    const f = rawFighter as Record<string, unknown>;
    const baseId =
      typeof f.id === 'string' && f.id.trim().length > 0 ? f.id.trim().slice(0, 32) : `fighter-${i + 1}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    const labelRaw = typeof f.label === 'string' ? f.label.trim() : '';
    const label = (labelRaw.length > 0 ? labelRaw : `Top ${i + 1}`).slice(0, 18);

    const weaponCandidate = typeof f.weaponId === 'string' ? (f.weaponId as WeaponId) : 'sword';
    const weaponId: WeaponId = VALID_WEAPONS.has(weaponCandidate) ? weaponCandidate : 'sword';

    const maxHp = Math.round(clampNumber(f.maxHp, 150, MIN_HP, MAX_HP));
    const radiusScale = Number(
      clampNumber(f.radiusScale, 1, MIN_RADIUS_SCALE, MAX_RADIUS_SCALE).toFixed(2)
    );
    const color = normalizeHexColor(f.color, FIGHTER_PALETTE[i % FIGHTER_PALETTE.length]!);

    let accentColor: string | undefined;
    if (typeof f.accentColor === 'string' && f.accentColor.trim().length > 0) {
      const normalizedAccent = normalizeHexColor(f.accentColor, '');
      if (normalizedAccent) {
        accentColor = normalizedAccent;
      }
    }

    const teamRaw = typeof f.team === 'string' ? f.team.trim() : '';
    const team = (teamRaw.length > 0 ? teamRaw : id).slice(0, 24);

    let hpDisplay: HpDisplayMode | undefined;
    if (typeof f.hpDisplay === 'string' && VALID_HP_DISPLAY.has(f.hpDisplay as HpDisplayMode)) {
      hpDisplay = f.hpDisplay as HpDisplayMode;
    }

    const avatarUrl =
      typeof f.avatarUrl === 'string' && f.avatarUrl.trim().length > 0 ? f.avatarUrl.trim() : undefined;

    fighters.push({
      id,
      label,
      weaponId,
      maxHp,
      radiusScale,
      color,
      accentColor,
      avatarUrl,
      hpDisplay,
      team
    });
  }

  if (countDistinctTeams(fighters) < 2) {
    return { ok: false, error: 'En az 2 farklı takım olmalı.' };
  }

  const modeCandidate = typeof input.mode === 'string' ? (input.mode as GameMode) : 'custom';
  const mode: GameMode = VALID_MODES.has(modeCandidate) ? modeCandidate : 'custom';

  const weaponModeCandidate =
    typeof input.weaponMode === 'string' ? (input.weaponMode as WeaponMode) : 'fixed';
  const weaponMode: WeaponMode = VALID_WEAPON_MODES.has(weaponModeCandidate)
    ? weaponModeCandidate
    : 'fixed';

  const introWheel = weaponMode === 'pickup' ? false : Boolean(input.introWheel);
  const seed = Math.floor(clampNumber(input.seed, 1337, 0, 999999999));
  const maxDurationSec = Math.round(
    clampNumber(input.maxDurationSec, 120, MIN_DURATION_SEC, MAX_DURATION_SEC)
  );

  const idRaw = typeof input.id === 'string' ? input.id.trim() : '';
  const id = (idRaw.length > 0 ? idRaw : `custom-${seed}`).slice(0, 48);

  const nameRaw = typeof input.name === 'string' ? input.name.trim() : '';
  const name = (nameRaw.length > 0 ? nameRaw : 'Özel Mod').slice(0, 32);

  const descRaw = typeof input.description === 'string' ? input.description.trim() : '';
  const description = descRaw.slice(0, 140);

  return {
    ok: true,
    scenario: {
      id,
      name,
      description,
      mode,
      seed,
      weaponMode,
      introWheel,
      maxDurationSec,
      arena,
      fighters
    }
  };
}
