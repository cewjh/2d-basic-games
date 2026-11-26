import { describe, expect, it } from 'vitest';
import { validateManifest } from '@games/core';

const validManifest = {
  id: 'weapon-ball',
  title: 'Weapon Ball Battles',
  description: 'Deterministic 2D arena battler',
  engine: 'custom-ts-canvas',
  entry: '/games/weapon-ball/index.html',
  aspectRatio: '9:16',
  tags: ['arena', 'physics'],
  version: '0.1.0',
  supportsCustomization: true
};

describe('validateManifest', () => {
  it('accepts a valid manifest', () => {
    const result = validateManifest(validManifest);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.id).toBe('weapon-ball');
    }
  });

  it('rejects non-kebab-case ids and invalid aspectRatio', () => {
    const result = validateManifest({
      ...validManifest,
      id: 'WeaponBall_1',
      aspectRatio: '4:3'
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('kebab-case'))).toBe(true);
      expect(result.errors.some((e) => e.includes('aspectRatio'))).toBe(true);
    }
  });

  it('rejects non-object inputs, invalid tags, and unsafe entry paths', () => {
    expect(validateManifest(null).ok).toBe(false);
    const bad = validateManifest({
      ...validManifest,
      entry: '../secret.html',
      tags: ['ok', ''],
      supportsCustomization: 'yes'
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.length).toBeGreaterThanOrEqual(3);
    }
  });
});
