export type GameAspectRatio = '9:16' | '16:9' | '1:1' | 'responsive';

export interface GameManifest {
  id: string;
  title: string;
  description: string;
  engine: string;
  entry: string;
  aspectRatio: GameAspectRatio;
  tags: string[];
  version: string;
  supportsCustomization: boolean;
}

const KEBAB_CASE_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VALID_ASPECT_RATIOS: ReadonlySet<string> = new Set([
  '9:16',
  '16:9',
  '1:1',
  'responsive'
]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validateManifest(
  input: unknown
): { ok: true; value: GameManifest } | { ok: false; errors: string[] } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Manifest must be a JSON object.'] };
  }

  const record = input as Record<string, unknown>;
  const errors: string[] = [];

  const requiredStrings = ['id', 'title', 'description', 'engine', 'entry', 'version'] as const;
  for (const field of requiredStrings) {
    if (!isNonEmptyString(record[field])) {
      errors.push(`Field "${field}" must be a non-empty string.`);
    }
  }

  if (isNonEmptyString(record.id) && !KEBAB_CASE_REGEX.test(record.id)) {
    errors.push(`Field "id" ("${record.id}") must be valid kebab-case.`);
  }

  if (
    isNonEmptyString(record.entry) &&
    (record.entry.includes('..') || !record.entry.endsWith('.html'))
  ) {
    errors.push(`Field "entry" ("${record.entry}") must be a safe .html path.`);
  }

  if (typeof record.aspectRatio !== 'string' || !VALID_ASPECT_RATIOS.has(record.aspectRatio)) {
    errors.push('Field "aspectRatio" must be one of: 9:16, 16:9, 1:1, responsive.');
  }

  if (
    !Array.isArray(record.tags) ||
    record.tags.some((tag) => typeof tag !== 'string' || tag.trim().length === 0)
  ) {
    errors.push('Field "tags" must be an array of non-empty strings.');
  }

  if (typeof record.supportsCustomization !== 'boolean') {
    errors.push('Field "supportsCustomization" must be a boolean.');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      id: record.id as string,
      title: record.title as string,
      description: record.description as string,
      engine: record.engine as string,
      entry: record.entry as string,
      aspectRatio: record.aspectRatio as GameAspectRatio,
      tags: [...(record.tags as string[])],
      version: record.version as string,
      supportsCustomization: record.supportsCustomization as boolean
    }
  };
}
