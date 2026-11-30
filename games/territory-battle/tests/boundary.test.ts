import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SIM_DIR = path.resolve(__dirname, '../src/sim');

const FORBIDDEN_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  { label: 'window', regex: /\bwindow\b/ },
  { label: 'document', regex: /\bdocument\b/ },
  { label: 'HTMLCanvasElement', regex: /\bHTMLCanvasElement\b/ },
  { label: 'CanvasRenderingContext2D', regex: /\bCanvasRenderingContext2D\b/ },
  { label: 'AudioContext', regex: /\bAudioContext\b/ },
  { label: 'webkitAudioContext', regex: /\bwebkitAudioContext\b/ },
  { label: 'Math.random', regex: /Math\.random\b/ },
  { label: 'Date.now', regex: /Date\.now\b/ },
  { label: 'performance.now', regex: /performance\.now\b/ },
  { label: 'requestAnimationFrame', regex: /\brequestAnimationFrame\b/ },
  { label: 'apps/hub import', regex: /apps\/hub/ },
  { label: 'other game import', regex: /(?<!@)games\/(?!territory-battle)/ }
];

describe('territory-battle headless simulation boundary', () => {
  it('contains zero DOM, Canvas, Audio, Math.random, Date.now, or forbidden imports under src/sim/', () => {
    const files = fs
      .readdirSync(SIM_DIR)
      .filter((name) => name.endsWith('.ts'))
      .sort();

    expect(files.length).toBeGreaterThanOrEqual(7);

    for (const file of files) {
      const fullPath = path.join(SIM_DIR, file);
      const source = fs.readFileSync(fullPath, 'utf8');
      for (const rule of FORBIDDEN_PATTERNS) {
        expect(source, `${file} must not reference ${rule.label}`).not.toMatch(rule.regex);
      }
    }
  });
});
