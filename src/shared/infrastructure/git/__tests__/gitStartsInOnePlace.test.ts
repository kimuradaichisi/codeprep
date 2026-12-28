import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..', '..', '..');

// Files that may start processes. git must go through prepareGit / runGit in each of them.
const ALLOWED = [
  'src/features/git/infrastructure/GitCliClient.ts',
  'src/shared/infrastructure/process/spawnProcess.ts',
];

const sources = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (['node_modules', 'dist', '__tests__', 'test'].includes(entry.name)) return [];
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.tsx?$/.test(entry.name) ? [file] : [];
  });

describe('starting processes', () => {
  it('happens only where git gets the safety settings', () => {
    const starters = ['src', 'apps'].flatMap(name => sources(join(ROOT, name)))
      .filter(file => /['"](node:)?child_process['"]/.test(readFileSync(file, 'utf8')))
      .map(file => relative(ROOT, file).replace(/\\/g, '/'));
    expect(starters.sort()).toEqual(ALLOWED);
    expect(readFileSync(join(ROOT, ALLOWED[0]), 'utf8')).toContain('prepareGit(');
  });
});
