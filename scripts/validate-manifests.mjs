import fs from 'node:fs';
import path from 'node:path';

const KEBAB_CASE_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALLOWED_ASPECT_RATIOS = new Set(['9:16', '16:9', '1:1', 'responsive']);

function validateSingleManifest(raw, slug, rootDir, seenIds) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return ['Manifest root must be a JSON object.'];
  }

  const stringFields = ['id', 'title', 'description', 'engine', 'entry', 'version'];
  for (const field of stringFields) {
    if (typeof raw[field] !== 'string' || raw[field].trim().length === 0) {
      errors.push(`Field "${field}" must be a non-empty string.`);
    }
  }

  if (typeof raw.id === 'string') {
    if (!KEBAB_CASE_REGEX.test(raw.id)) {
      errors.push(`Field "id" ("${raw.id}") must be kebab-case.`);
    }
    if (raw.id !== slug) {
      errors.push(`Field "id" ("${raw.id}") must match folder name "${slug}".`);
    }
    if (seenIds.has(raw.id)) {
      errors.push(`Duplicate game id "${raw.id}".`);
    }
    seenIds.add(raw.id);
  }

  if (typeof raw.entry === 'string') {
    if (raw.entry.includes('..') || !raw.entry.endsWith('.html')) {
      errors.push(`Field "entry" ("${raw.entry}") must be a safe .html path.`);
    } else {
      const normalizedRel = raw.entry.replace(/^\/+/, '');
      const entryFile = path.resolve(rootDir, normalizedRel);
      if (!fs.existsSync(entryFile)) {
        errors.push(`Entry file does not exist on disk: "${normalizedRel}".`);
      }
    }
  }

  if (typeof raw.aspectRatio !== 'string' || !ALLOWED_ASPECT_RATIOS.has(raw.aspectRatio)) {
    errors.push(
      `Field "aspectRatio" must be one of: ${Array.from(ALLOWED_ASPECT_RATIOS).join(', ')}.`
    );
  }

  if (
    !Array.isArray(raw.tags) ||
    raw.tags.some((tag) => typeof tag !== 'string' || tag.trim().length === 0)
  ) {
    errors.push('Field "tags" must be an array of non-empty strings.');
  }

  if (typeof raw.supportsCustomization !== 'boolean') {
    errors.push('Field "supportsCustomization" must be a boolean.');
  }

  return errors;
}

function main() {
  const rootDir = process.cwd();
  const gamesDir = path.join(rootDir, 'games');

  if (!fs.existsSync(gamesDir)) {
    console.log('Manifest validation passed: 0 game(s) checked.');
    return;
  }

  const gameDirs = fs
    .readdirSync(gamesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (gameDirs.length === 0) {
    console.log('Manifest validation passed: 0 game(s) checked.');
    return;
  }

  const seenIds = new Set();
  const failures = [];

  for (const slug of gameDirs) {
    const manifestPath = path.join(gamesDir, slug, 'game.manifest.json');
    if (!fs.existsSync(manifestPath)) {
      failures.push(`[${slug}] Missing game.manifest.json`);
      continue;
    }

    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (err) {
      failures.push(`[${slug}] Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }

    const errors = validateSingleManifest(parsed, slug, rootDir, seenIds);
    for (const error of errors) {
      failures.push(`[${slug}] ${error}`);
    }
  }

  if (failures.length > 0) {
    console.error('Manifest validation failed:');
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    process.exit(1);
  }

  console.log(`Manifest validation passed: ${gameDirs.length} game(s) checked.`);
}

main();
