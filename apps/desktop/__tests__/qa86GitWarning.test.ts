/*
 * Independent verification of Redmine #86 (claude-qa).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectRegistryStore } from '../../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { handleAnalyzeProjects, handleDiscoverFiles } from '../DesktopAnalysisHandlers';

vi.mock('electron', () => ({ clipboard: { readText: () => '' } }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

let root = '';
let projectRoot = '';
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', ...args], { cwd: root, stdio: 'ignore' });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa86-'));
  projectRoot = root;
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'order.ts'), 'export const order = 1;\n');
});
// Git may still be closing in the folder. Only the asynchronous form waits and tries again.
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const registry = () =>
  ({ getByIds: async () => [{ id: 'p', name: 'p', rootPath: projectRoot, excludePatterns: ['.git'] }] }) as unknown as ProjectRegistryStore;

const RUNS = {
  'text search': () => handleAnalyzeProjects(registry(), { query: 'order', projectIds: ['p'], contextLines: 0 }),
  'file discovery by text': () => handleDiscoverFiles(registry(), { projectIds: ['p'], recipe: { kind: 'text', query: 'order' } }),
  'file discovery of changes': () => handleDiscoverFiles(registry(), { projectIds: ['p'], recipe: { kind: 'gitDiff' } }),
} as const;
const NAMES = Object.keys(RUNS) as (keyof typeof RUNS)[];

const gitWarnings = async (name: keyof typeof RUNS) =>
  (await RUNS[name]()).warnings.filter((w) => w.kind === 'gitFailure' || /git metadata/i.test(w.message));

describe('#86 a folder without Git is not warned about', () => {
  it.each(NAMES)('%s', async (name) => {
    expect(await gitWarnings(name)).toEqual([]);
  });

  it('still returns the search result', async () => {
    expect(JSON.stringify(await RUNS['text search']())).toContain('order.ts');
  });
});

const BREAKAGES: Readonly<Record<string, () => void>> = {
  'a broken index': () => {
    git('init');
    git('add', '.');
    git('commit', '-m', 'one');
    writeFileSync(join(root, '.git', 'index'), 'broken');
  },
  'a broken index, opened in a subfolder': () => {
    git('init');
    git('add', '.');
    git('commit', '-m', 'one');
    writeFileSync(join(root, '.git', 'index'), 'broken');
    projectRoot = join(root, 'src');
  },
  'a .git file that points nowhere': () => writeFileSync(join(root, '.git'), 'gitdir: ./missing\n'),
};

describe('#86 a Git folder that cannot be read is still warned about', () => {
  it.each(Object.keys(BREAKAGES))('%s', async (breakage) => {
    BREAKAGES[breakage]!();
    // A file discovery by text reads nothing from Git, so only the runs that do are expected to warn.
    for (const name of ['text search', 'file discovery of changes'] as const) expect([name, (await gitWarnings(name)).length > 0]).toEqual([name, true]);
  });
});
