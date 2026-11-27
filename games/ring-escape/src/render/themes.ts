import type { ThemeId } from '../sim';

export interface ThemePalette {
  id: ThemeId;
  label: string;
  stops: readonly [string, string, string];
  glowAccent: string;
  counterTint: string;
  arenaAura: string;
}

export const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  'neon-prism': {
    id: 'neon-prism',
    label: 'Neon Prizma',
    stops: ['#22D3EE', '#8B5CF6', '#F43F5E'],
    glowAccent: '#22D3EE',
    counterTint: 'rgba(224, 242, 254, 0.11)',
    arenaAura: 'rgba(34, 211, 238, 0.08)'
  },
  'amber-forge': {
    id: 'amber-forge',
    label: 'Amber Ateş',
    stops: ['#FDE047', '#F59E0B', '#FF4D2E'],
    glowAccent: '#F59E0B',
    counterTint: 'rgba(253, 224, 71, 0.11)',
    arenaAura: 'rgba(245, 158, 11, 0.08)'
  },
  'arctic-ice': {
    id: 'arctic-ice',
    label: 'Buzul',
    stops: ['#E0F2FE', '#38BDF8', '#2563EB'],
    glowAccent: '#38BDF8',
    counterTint: 'rgba(224, 242, 254, 0.12)',
    arenaAura: 'rgba(56, 189, 248, 0.08)'
  },
  'solar-gold': {
    id: 'solar-gold',
    label: 'Altın',
    stops: ['#FEF08A', '#FACC15', '#EA580C'],
    glowAccent: '#FACC15',
    counterTint: 'rgba(254, 240, 138, 0.11)',
    arenaAura: 'rgba(250, 204, 21, 0.08)'
  }
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpRgb(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function sampleRingColor(
  theme: ThemePalette,
  ringIndex: number,
  totalRings: number
): string {
  const t = totalRings <= 1 ? 0.5 : Math.max(0, Math.min(1, ringIndex / (totalRings - 1)));
  if (t <= 0.5) {
    return lerpRgb(theme.stops[0], theme.stops[1], t * 2);
  }
  return lerpRgb(theme.stops[1], theme.stops[2], (t - 0.5) * 2);
}
