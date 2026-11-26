import { describe, expect, it } from 'vitest';
import type { GameManifest } from '@games/core';
import { collectTags, filterGames } from '../src/registry';

const sampleGames: GameManifest[] = [
  {
    id: 'weapon-ball',
    title: 'Weapon Ball Battles',
    description: '120 Hz deterministic arena battler',
    engine: 'custom-ts-canvas',
    entry: '/games/weapon-ball/index.html',
    aspectRatio: '9:16',
    tags: ['arena', 'physics'],
    version: '0.1.0',
    supportsCustomization: true
  },
  {
    id: 'block-breaker',
    title: 'Neon Block Breaker',
    description: 'Ricochet puzzle arcade',
    engine: 'custom-ts-canvas',
    entry: '/games/block-breaker/index.html',
    aspectRatio: '9:16',
    tags: ['puzzle', 'physics'],
    version: '0.1.0',
    supportsCustomization: false
  }
];

describe('hub registry helpers', () => {
  it('collects unique sorted tags across manifests', () => {
    expect(collectTags(sampleGames)).toEqual(['arena', 'physics', 'puzzle']);
    expect(collectTags([])).toEqual([]);
  });

  it('filters games by search query and active tag', () => {
    expect(filterGames(sampleGames, '', null)).toHaveLength(2);
    expect(filterGames(sampleGames, 'weapon', null).map((g) => g.id)).toEqual(['weapon-ball']);
    expect(filterGames(sampleGames, '', 'puzzle').map((g) => g.id)).toEqual(['block-breaker']);
    expect(filterGames(sampleGames, 'ricochet', 'physics').map((g) => g.id)).toEqual([
      'block-breaker'
    ]);
    expect(filterGames(sampleGames, 'weapon', 'puzzle')).toHaveLength(0);
  });
});
