import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createExclusion } from '../projectExclusion';

describe('createExclusion', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'codeprep-exclusion-'));
    await writeFile(join(root, '.gitignore'), 'notes.txt\n');
  });
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  it('leaves out default excludes, .gitignore and extra patterns', async () => {
    const isExcluded = await createExclusion({ root, extraPatterns: ['extra/'] });

    const excluded = ['.env', 'k.pem', 'a/node_modules/x.js', 'notes.txt', 'extra/a.ts'];
    expect(excluded.filter((path) => !isExcluded(path))).toEqual([]);
    expect(isExcluded('node_modules', true)).toBe(true);
    expect(['src/a.ts', '.env.example'].filter((path) => isExcluded(path))).toEqual([]);
  });

  it('ignores case for .env and key files', async () => {
    const isExcluded = await createExclusion({ root, useGitignore: false });

    expect(['.ENV', 'K.PEM', 'a/ID_RSA'].filter((path) => !isExcluded(path))).toEqual([]);
  });

  it('keeps the default excludes when .gitignore is turned off', async () => {
    const isExcluded = await createExclusion({ root, useGitignore: false });

    expect([isExcluded('.env'), isExcluded('notes.txt')]).toEqual([true, false]);
  });
});
