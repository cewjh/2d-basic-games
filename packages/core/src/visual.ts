export type HpDisplayMode = 'center' | 'badge' | 'ring';

export interface BallVisualConfig {
  id: string;
  label: string;
  color: string;
  accentColor?: string;
  avatarUrl?: string;
  hpDisplay?: HpDisplayMode;
  team?: string;
}

export function resolveHpDisplayMode(
  config: Pick<BallVisualConfig, 'avatarUrl' | 'hpDisplay'>
): HpDisplayMode {
  if (config.hpDisplay) {
    return config.hpDisplay;
  }
  return config.avatarUrl ? 'badge' : 'center';
}
