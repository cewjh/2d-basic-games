import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  resolve: {
    alias: {
      '@games/core': path.resolve(__dirname, 'packages/core/src/index.ts'),
      '@games/audio': path.resolve(__dirname, 'packages/audio/src/index.ts')
    }
  },
  test: {
    environment: 'node',
    include: [
      'packages/*/tests/**/*.test.ts',
      'apps/*/tests/**/*.test.ts',
      'games/*/tests/**/*.test.ts'
    ]
  }
});
