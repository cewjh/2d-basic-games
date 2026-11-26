import { cloneScenario, normalizeScenario, type ScenarioConfig } from '../sim';

export const CUSTOM_SCENARIOS_STORAGE_KEY = 'wb_custom_scenarios_v1';

export type StorageReader = Pick<Storage, 'getItem'>;
export type StorageReadWriter = Pick<Storage, 'getItem' | 'setItem'>;

function getBrowserStorage(): Storage | undefined {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function stripEphemeralAvatars(scenario: ScenarioConfig): ScenarioConfig {
  const cloned = cloneScenario(scenario);
  cloned.fighters = cloned.fighters.map((f) => {
    if (f.avatarUrl && f.avatarUrl.startsWith('blob:')) {
      return { ...f, avatarUrl: undefined };
    }
    return f;
  });
  return cloned;
}

export function loadCustomScenarios(storage: StorageReader | undefined = getBrowserStorage()): ScenarioConfig[] {
  if (!storage) {
    return [];
  }
  try {
    const raw = storage.getItem(CUSTOM_SCENARIOS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const result: ScenarioConfig[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      const normalized = normalizeScenario(item);
      if (normalized.ok && !seenIds.has(normalized.scenario.id)) {
        seenIds.add(normalized.scenario.id);
        result.push(stripEphemeralAvatars({ ...normalized.scenario, mode: 'custom' }));
      }
    }
    return result;
  } catch {
    return [];
  }
}

function writeCustomScenarios(
  scenarios: readonly ScenarioConfig[],
  storage: StorageReadWriter | undefined
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(CUSTOM_SCENARIOS_STORAGE_KEY, JSON.stringify(scenarios));
  } catch {
    // Ignore quota or sandboxed storage errors gracefully
  }
}

export function saveCustomScenario(
  scenario: ScenarioConfig,
  storage: StorageReadWriter | undefined = getBrowserStorage()
): ScenarioConfig[] {
  const normalized = normalizeScenario({ ...scenario, mode: 'custom' });
  const existing = loadCustomScenarios(storage);
  if (!normalized.ok) {
    return existing;
  }
  const clean = stripEphemeralAvatars({ ...normalized.scenario, mode: 'custom' });
  const idx = existing.findIndex((item) => item.id === clean.id);
  const next = [...existing];
  if (idx >= 0) {
    next[idx] = clean;
  } else {
    next.push(clean);
  }
  writeCustomScenarios(next, storage);
  return next;
}

export function deleteCustomScenario(
  id: string,
  storage: StorageReadWriter | undefined = getBrowserStorage()
): ScenarioConfig[] {
  const existing = loadCustomScenarios(storage);
  const next = existing.filter((item) => item.id !== id);
  writeCustomScenarios(next, storage);
  return next;
}

export function exportScenarioJson(scenario: ScenarioConfig): string {
  return JSON.stringify(stripEphemeralAvatars(scenario), null, 2);
}

export function parseScenarioJson(
  jsonText: string
): { ok: true; scenario: ScenarioConfig } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    const normalized = normalizeScenario(parsed);
    if (!normalized.ok) {
      return normalized;
    }
    return {
      ok: true,
      scenario: stripEphemeralAvatars({ ...normalized.scenario, mode: 'custom' })
    };
  } catch {
    return { ok: false, error: 'Geçersiz JSON dosyası.' };
  }
}
