import { describe, expect, it } from 'vitest';
import {
  isTeamBattle,
  MAX_ARENA_SIZE,
  MAX_DURATION_SEC,
  MAX_FIGHTERS,
  MAX_HP,
  MAX_RADIUS_SCALE,
  MIN_ARENA_SIZE,
  MIN_DURATION_SEC,
  MIN_HP,
  MIN_RADIUS_SCALE,
  normalizeScenario,
  resolveTeamColorMap,
  TEAM_PALETTE
} from '../src/sim';

describe('weapon-ball scenario validation & team helpers', () => {
  it('detects team battles and resolves consistent team colors', () => {
    const ffa = [
      { id: 'f1', team: 'Solo 1' },
      { id: 'f2', team: 'Solo 2' },
      { id: 'f3', team: 'Solo 3' }
    ];
    expect(isTeamBattle(ffa)).toBe(false);

    const teams = [
      { id: 'a1', team: 'Alpha' },
      { id: 'a2', team: 'Alpha' },
      { id: 'b1', team: 'Beta', accentColor: '#06B6D4' },
      { id: 'b2', team: 'Beta' }
    ];
    expect(isTeamBattle(teams)).toBe(true);

    const colors = resolveTeamColorMap(teams);
    expect(colors.get('Alpha')).toBe(TEAM_PALETTE[0]);
    expect(colors.get('Beta')).toBe('#06B6D4');
  });

  it('rejects malformed payloads, invalid fighter counts, and single-team configs', () => {
    expect(normalizeScenario(null).ok).toBe(false);
    expect(normalizeScenario({ fighters: [] }).ok).toBe(false);

    const tooFew = normalizeScenario({
      fighters: [{ id: 'a', label: 'A', weaponId: 'sword', maxHp: 100, color: '#FF6464', team: 'A' }]
    });
    expect(tooFew.ok).toBe(false);

    const tooManyFighters = Array.from({ length: MAX_FIGHTERS + 1 }, (_, i) => ({
      id: `f${i}`,
      label: `F${i}`,
      weaponId: 'sword',
      maxHp: 100,
      color: '#FF6464',
      team: i % 2 === 0 ? 'A' : 'B'
    }));
    expect(normalizeScenario({ fighters: tooManyFighters }).ok).toBe(false);

    const singleTeam = normalizeScenario({
      fighters: [
        { id: 'a1', label: 'A1', weaponId: 'sword', maxHp: 100, color: '#FF6464', team: 'Same' },
        { id: 'a2', label: 'A2', weaponId: 'bow', maxHp: 100, color: '#22C55E', team: 'Same' }
      ]
    });
    expect(singleTeam).toEqual({ ok: false, error: 'En az 2 farklı takım olmalı.' });
  });

  it('normalizes and clamps custom scenarios safely within bounds', () => {
    const res = normalizeScenario({
      id: '  my-custom  ',
      name: '  Custom 3v3  ',
      mode: 'custom',
      seed: -50,
      weaponMode: 'pickup',
      introWheel: true,
      maxDurationSec: 999,
      arena: {
        initialSize: 2000,
        minSize: 100,
        gravityEnabled: true,
        shrinkArena: true,
        shrinkRate: 999
      },
      fighters: [
        {
          id: 'dup',
          label: 'Alpha Knight',
          weaponId: 'sword',
          maxHp: 99999,
          radiusScale: 5,
          color: '#abc',
          team: 'Red'
        },
        {
          id: 'dup',
          label: 'Beta Archer',
          weaponId: 'invalid-weapon',
          maxHp: 1,
          radiusScale: 0.1,
          color: 'not-a-color',
          team: 'Blue'
        }
      ]
    });

    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }

    const sc = res.scenario;
    expect(sc.id).toBe('my-custom');
    expect(sc.name).toBe('Custom 3v3');
    expect(sc.seed).toBe(0);
    expect(sc.weaponMode).toBe('pickup');
    expect(sc.introWheel).toBe(false);
    expect(sc.maxDurationSec).toBe(MAX_DURATION_SEC);
    expect(sc.arena.initialSize).toBe(MAX_ARENA_SIZE);
    expect(sc.arena.minSize).toBe(MIN_ARENA_SIZE);
    expect(sc.arena.shrinkRate).toBe(40);

    expect(sc.fighters[0]!.id).toBe('dup');
    expect(sc.fighters[0]!.maxHp).toBe(MAX_HP);
    expect(sc.fighters[0]!.radiusScale).toBe(MAX_RADIUS_SCALE);
    expect(sc.fighters[0]!.color).toBe('#AABBCC');

    expect(sc.fighters[1]!.id).toBe('dup-2');
    expect(sc.fighters[1]!.weaponId).toBe('sword');
    expect(sc.fighters[1]!.maxHp).toBe(MIN_HP);
    expect(sc.fighters[1]!.radiusScale).toBe(MIN_RADIUS_SCALE);
    expect(sc.fighters[1]!.color).toMatch(/^#[0-9A-F]{6}$/);

    const minDur = normalizeScenario({
      maxDurationSec: 2,
      fighters: [
        { id: 'a', label: 'A', weaponId: 'sword', maxHp: 100, color: '#FF6464', team: 'A' },
        { id: 'b', label: 'B', weaponId: 'bow', maxHp: 100, color: '#22C55E', team: 'B' }
      ]
    });
    expect(minDur.ok && minDur.scenario.maxDurationSec).toBe(MIN_DURATION_SEC);
  });
});
