import { validateManifest, type GameManifest } from '@games/core';

const manifestModules = import.meta.glob('../../../games/*/game.manifest.json', {
  eager: true
});

function extractManifestPayload(mod: unknown): unknown {
  if (mod && typeof mod === 'object' && 'default' in mod) {
    return (mod as { default: unknown }).default;
  }
  return mod;
}

export function loadGames(): GameManifest[] {
  const games: GameManifest[] = [];

  for (const [filePath, rawModule] of Object.entries(manifestModules)) {
    const payload = extractManifestPayload(rawModule);
    const result = validateManifest(payload);
    if (!result.ok) {
      console.warn(`Invalid game manifest skipped (${filePath}):`, result.errors.join('; '));
      continue;
    }
    games.push(result.value);
  }

  games.sort((a, b) => a.title.localeCompare(b.title, 'tr'));
  return games;
}

export function collectTags(games: readonly GameManifest[]): string[] {
  const tagSet = new Set<string>();
  for (const game of games) {
    for (const tag of game.tags) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'tr'));
}

export function filterGames(
  games: readonly GameManifest[],
  query: string,
  activeTag: string | null
): GameManifest[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('tr');

  return games.filter((game) => {
    if (activeTag && !game.tags.includes(activeTag)) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    const haystack = [game.title, game.description, game.id, ...game.tags]
      .join(' ')
      .toLocaleLowerCase('tr');
    return haystack.includes(normalizedQuery);
  });
}
