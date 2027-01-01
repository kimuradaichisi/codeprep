/*
 * Additional verification of Redmine #86 (claude-qa): other layouts of a Git folder.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectRegistryStore } from '../../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { handleAnalyzeProjects, handleDiscoverFiles } from '../DesktopAnalysisHandlers';

vi.mock('electron', () => ({ clipboard: { readText: () => '' } }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let base = '';
let opened = '';
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', '-c', 'protocol.file.allow=always', ...args], { cwd, stdio: 'ignore' });
const makeRepo = (name: string): string => {
  const dir = join(base, name);
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'order.ts'), 'export const order = 1;\n');
  git(dir, 'init');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'one');
  return dir;
};

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'codeprep-qa86b-'));
});
// Git may still be closing in the folder. Only the asynchronous form waits and tries again.
afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const registry = () =>
  ({ getByIds: async () => [{ id: 'p', name: 'p', rootPath: opened, excludePatterns: ['.git'] }] }) as unknown as ProjectRegistryStore;
const textSearch = () => handleAnalyzeProjects(registry(), { query: 'order', projectIds: ['p'], contextLines: 0 });
const changes = () => handleDiscoverFiles(registry(), { projectIds: ['p'], recipe: { kind: 'gitDiff' } });
const warned = async () =>
  Promise.all([textSearch(), changes()].map(async (run) => (await run).warnings.some((w) => w.kind === 'gitFailure')));
const edit = () => writeFileSync(join(opened, 'order.ts'), 'export const order = 2;\n');

const HEALTHY: Readonly<Record<string, () => string>> = {
  'a subfolder': () => join(makeRepo('r'), 'src'),
  'a linked worktree (.git is a file)': () => {
    git(makeRepo('r'), 'worktree', 'add', join(base, 'wt'));
    return join(base, 'wt', 'src');
  },
  'a submodule (.git is a file)': () => {
    const lib = makeRepo('lib');
    const app = makeRepo('app');
    git(app, 'submodule', 'add', lib, 'lib');
    return join(app, 'lib', 'src');
  },
};

describe('#86 healthy Git folders are read without a warning', () => {
  it.each(Object.keys(HEALTHY))('%s', async (layout) => {
    opened = HEALTHY[layout]!();
    edit();
    expect(await warned()).toEqual([false, false]);
    expect(JSON.stringify(await changes())).toContain('order.ts');
  });

  it('a repository without a commit', async () => {
    opened = join(base, 'new');
    mkdirSync(opened);
    git(opened, 'init');
    writeFileSync(join(opened, 'order.ts'), 'export const order = 1;\n');
    expect(await warned()).toEqual([false, false]);
  });
});

const BROKEN: Readonly<Record<string, () => string>> = {
  'a worktree whose Git directory is gone': () => {
    const repo = makeRepo('r');
    git(repo, 'worktree', 'add', join(base, 'wt'));
    rmSync(join(repo, '.git', 'worktrees'), { recursive: true, force: true });
    return join(base, 'wt', 'src');
  },
  'a damaged HEAD': () => {
    const repo = makeRepo('r');
    writeFileSync(join(repo, '.git', 'HEAD'), 'garbage\n');
    return join(repo, 'src');
  },
  'a .git file with other text': () => {
    mkdirSync(join(base, 'x'));
    writeFileSync(join(base, 'x', '.git'), 'not a pointer\n');
    writeFileSync(join(base, 'x', 'order.ts'), 'export const order = 1;\n');
    return join(base, 'x');
  },
};

describe('#86 broken Git folders are still warned about', () => {
  it.each(Object.keys(BROKEN))('%s', async (layout) => {
    opened = BROKEN[layout]!();
    expect(await warned()).toEqual([true, true]);
  });
});

describe('#86 a folder opened through a link', () => {
  const link = (target: string) => {
    symlinkSync(target, join(base, 'link'), 'junction');
    return join(base, 'link');
  };

  it('is read without a warning when Git works', async () => {
    opened = link(join(makeRepo('r'), 'src'));
    expect(await warned()).toEqual([false, false]);
  });

  it('is not warned about when it leads out of a repository to a folder without Git', async () => {
    const repo = makeRepo('r');
    mkdirSync(join(base, 'plain'));
    writeFileSync(join(base, 'plain', 'order.ts'), 'export const order = 1;\n');
    opened = join(repo, 'out');
    symlinkSync(join(base, 'plain'), opened, 'junction');
    expect(await warned()).toEqual([false, false]);
  });

  it('is warned about when the repository it points into is broken', async () => {
    const repo = makeRepo('r');
    writeFileSync(join(repo, '.git', 'HEAD'), 'garbage\n');
    opened = link(join(repo, 'src'));
    expect(await warned()).toEqual([true, true]);
  });
});

describe('#86 without a git program', () => {
  const path = process.env.PATH;
  afterEach(() => {
    process.env.PATH = path;
  });
  const withoutGit = () => {
    process.env.PATH = (path ?? '').split(delimiter).filter((dir) => !/git/i.test(dir)).join(delimiter);
  };

  it.each([['a Git folder', true], ['another folder', false]] as const)('%s is warned about: %s', async (_name, expected) => {
    opened = expected ? makeRepo('r') : base;
    withoutGit();
    expect((await changes()).warnings.some((w) => w.kind === 'gitFailure')).toBe(expected);
  });
});
