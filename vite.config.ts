import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Discovers game HTML entrypoints under `games/<slug>/index.html`.
 * Returns an empty object when `games/` is missing or contains no games.
 */
function discoverGameEntries(rootDir: string): Record<string, string> {
  const gamesDir = path.join(rootDir, 'games');
  if (!fs.existsSync(gamesDir)) {
    return {};
  }

  const entries: Record<string, string> = {};
  for (const dirent of fs.readdirSync(gamesDir, { withFileTypes: true })) {
    if (!dirent.isDirectory()) {
      continue;
    }
    const htmlPath = path.resolve(gamesDir, dirent.name, 'index.html');
    if (fs.existsSync(htmlPath)) {
      entries[`games/${dirent.name}`] = htmlPath;
    }
  }
  return entries;
}

export default defineConfig({
  root: '.',
  resolve: {
    alias: {
      '@games/core': path.resolve(__dirname, 'packages/core/src/index.ts'),
      '@games/audio': path.resolve(__dirname, 'packages/audio/src/index.ts')
    }
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        hub: path.resolve(__dirname, 'apps/hub/index.html'),
        ...discoverGameEntries(__dirname)
      }
    }
  }
});
