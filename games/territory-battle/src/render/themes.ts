import type { ThemeId } from '../sim';

export interface TerritoryTheme {
  id: ThemeId;
  label: string;
  bgTop: string;
  bgBottom: string;
  arenaBg: string;
  arenaBorder: string;
  wallFill: string;
  wallStroke: string;
  neutralFill: string;
  gridLine: string;
  frontierColor: string;
  cellHighlight: string;
  cellShade: string;
  ambientAlpha: number;
  pillBg: string;
  hudCardBg: string;
  hudBorder: string;
  textPrimary: string;
  textSecondary: string;
  accentGold: string;
  glow: boolean;
}

export const TERRITORY_THEMES: Record<ThemeId, TerritoryTheme> = {
  'arcade-clash': {
    id: 'arcade-clash',
    label: 'Arcade Çarpışma',
    bgTop: '#0D0E11',
    bgBottom: '#151822',
    arenaBg: '#12141B',
    arenaBorder: '#3B4254',
    wallFill: '#2E3342',
    wallStroke: '#4B556D',
    neutralFill: '#171A23',
    gridLine: 'rgba(255, 255, 255, 0.05)',
    frontierColor: 'rgba(243, 244, 246, 0.55)',
    cellHighlight: 'rgba(255, 255, 255, 0.09)',
    cellShade: 'rgba(0, 0, 0, 0.14)',
    ambientAlpha: 0.14,
    pillBg: 'rgba(13, 14, 17, 0.88)',
    hudCardBg: 'rgba(20, 22, 27, 0.94)',
    hudBorder: '#2E3342',
    textPrimary: '#F3F4F6',
    textSecondary: '#A4ACB9',
    accentGold: '#F59E0B',
    glow: false
  },
  'neon-grid': {
    id: 'neon-grid',
    label: 'Neon Izgara',
    bgTop: '#090B12',
    bgBottom: '#11162B',
    arenaBg: '#0B0F1E',
    arenaBorder: '#22D3EE',
    wallFill: '#312E81',
    wallStroke: '#22D3EE',
    neutralFill: '#10152B',
    gridLine: 'rgba(34, 211, 238, 0.09)',
    frontierColor: 'rgba(255, 255, 255, 0.62)',
    cellHighlight: 'rgba(255, 255, 255, 0.11)',
    cellShade: 'rgba(0, 0, 0, 0.16)',
    ambientAlpha: 0.17,
    pillBg: 'rgba(9, 11, 18, 0.9)',
    hudCardBg: 'rgba(13, 17, 36, 0.94)',
    hudBorder: '#263464',
    textPrimary: '#F3F4F6',
    textSecondary: '#94A3B8',
    accentGold: '#22D3EE',
    glow: true
  },
  'imperial-gold': {
    id: 'imperial-gold',
    label: 'İmparatorluk',
    bgTop: '#100E0C',
    bgBottom: '#1D1813',
    arenaBg: '#15110D',
    arenaBorder: '#D97706',
    wallFill: '#453827',
    wallStroke: '#D97706',
    neutralFill: '#1B1611',
    gridLine: 'rgba(217, 119, 6, 0.08)',
    frontierColor: 'rgba(253, 224, 71, 0.56)',
    cellHighlight: 'rgba(254, 243, 199, 0.09)',
    cellShade: 'rgba(0, 0, 0, 0.16)',
    ambientAlpha: 0.14,
    pillBg: 'rgba(16, 14, 12, 0.9)',
    hudCardBg: 'rgba(24, 19, 14, 0.94)',
    hudBorder: '#453827',
    textPrimary: '#FEF3C7',
    textSecondary: '#D6C7B2',
    accentGold: '#FBBF24',
    glow: false
  },
  'arctic-front': {
    id: 'arctic-front',
    label: 'Kuzey Cephesi',
    bgTop: '#0B1118',
    bgBottom: '#13202E',
    arenaBg: '#0E1722',
    arenaBorder: '#7DD3FC',
    wallFill: '#2A3E52',
    wallStroke: '#7DD3FC',
    neutralFill: '#13202D',
    gridLine: 'rgba(125, 211, 252, 0.08)',
    frontierColor: 'rgba(224, 242, 254, 0.58)',
    cellHighlight: 'rgba(240, 249, 255, 0.1)',
    cellShade: 'rgba(0, 0, 0, 0.14)',
    ambientAlpha: 0.15,
    pillBg: 'rgba(11, 17, 24, 0.9)',
    hudCardBg: 'rgba(14, 23, 34, 0.94)',
    hudBorder: '#2A3E52',
    textPrimary: '#F0F9FF',
    textSecondary: '#9CC0D9',
    accentGold: '#7DD3FC',
    glow: false
  }
};

export function getTerritoryTheme(id: ThemeId): TerritoryTheme {
  return TERRITORY_THEMES[id] ?? TERRITORY_THEMES['arcade-clash'];
}
