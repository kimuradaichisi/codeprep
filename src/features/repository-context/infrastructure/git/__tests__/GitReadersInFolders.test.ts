import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GitCoChangeClient } from '../GitCoChangeClient';
import { GitHistoryReader } from '../GitHistoryReader';
import { createSandbox, type Sandbox } from './hostileRepository';

// Each case starts git many times.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let box: Sandbox;
let repo = '';

const write = (file: string, content: string): void => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), content);
};
const commitAll = (): void => {
  box.git(repo, 'add', '-A');
  box.git(repo, 'commit', '--quiet', '-m', 'change');
};
const opened = (folder = 'pkg') => ({ id: 'p', name: 'P', rootPath: join(repo, folder) });
const commitPaths = async (ref: string) => [...(await new GitHistoryReader().getCommitPaths(opened(), ref)).paths].sort();

beforeEach(() => {
  box = createSandbox();
  repo = join(box.root, 'repo');
  mkdirSync(repo);
  box.git(repo, 'init', '--quiet', '-b', 'main');
});
afterEach(() => box.dispose());

describe('a folder below the repository root', () => {
  const NAMES = ['src/a b.ts', 'src/plain.ts', '日本語/変更.ts'];

  beforeEach(() => {
    [...NAMES.map((name) => `pkg/${name}`), 'pkg/notes.md', 'outside.ts'].forEach((file) => write(file, '1\n'));
    commitAll();
  });

  it('gets committed paths relative to itself, and none from outside', async () => {
    const expected = [...NAMES, 'notes.md'].sort();

    expect(await commitPaths('HEAD')).toEqual(expected);
  });

  it('gets the files an annotated tag points at', async () => {
    box.git(repo, 'tag', '-a', 'v1', '-m', 'release message');

    expect(await commitPaths('v1')).toEqual([...NAMES, 'notes.md'].sort());
  });

  it('gets nothing for a commit that only changed files outside', async () => {
    write('outside.ts', '2\n');
    commitAll();

    expect(await new GitHistoryReader().getCommitPaths(opened(), 'HEAD')).toEqual({ paths: [] });
  });

  it('gets relative paths for a merge commit', async () => {
    box.git(repo, 'checkout', '--quiet', '-b', 'side');
    ['pkg/src/plain.ts', 'outside.ts'].forEach((file) => write(file, 'side\n'));
    commitAll();
    box.git(repo, 'checkout', '--quiet', 'main');
    ['pkg/src/plain.ts', 'outside.ts'].forEach((file) => write(file, 'main\n'));
    commitAll();
    expect(() => box.git(repo, 'merge', '--quiet', 'side')).toThrow();
    ['pkg/src/plain.ts', 'outside.ts'].forEach((file) => write(file, 'resolved\n'));
    commitAll();

    expect(await commitPaths('HEAD')).toEqual(['src/plain.ts']);
  });

  it('recommends documents changed with a file, by their path in the folder', async () => {
    const found = await new GitCoChangeClient().recommend(opened(), 'src/plain.ts');

    expect(found.map((item) => item.relativePath)).toEqual(['notes.md']);
  });

  it('recommends documents with spaces or Japanese in their names, from the root and from a folder', async () => {
    ['pkg/src/plain.ts', 'pkg/使い方 メモ.md', 'out.md'].forEach((file) => write(file, '2\n'));
    commitAll();
    const recommend = async (folder: string, file: string) =>
      (await new GitCoChangeClient().recommend(opened(folder), file)).map((item) => item.relativePath).sort();

    expect(await recommend('', 'pkg/src/plain.ts')).toEqual(['out.md', 'pkg/notes.md', 'pkg/使い方 メモ.md']);
    expect(await recommend('pkg', 'src/plain.ts')).toEqual(['notes.md', '使い方 メモ.md']);
  });

  it('reads a range between annotated tags as before', async () => {
    box.git(repo, 'tag', '-a', 'v1', '-m', 'first');
    write('pkg/src/plain.ts', '2\n');
    commitAll();
    box.git(repo, 'tag', '-a', 'v2', '-m', 'second');

    expect(await commitPaths('v1..v2')).toEqual(['src/plain.ts']);
  });

  it.each([
    ['a branch whose change was taken back', ['revert', '--no-edit', 'HEAD'], []],
    ['a branch merged with "-s ours"', [], ['-s', 'ours']],
  ])('keeps the files of %s in a range', async (_name, undo, strategy) => {
    box.git(repo, 'tag', 'b3');
    box.git(repo, 'checkout', '--quiet', '-b', 'undone');
    write('pkg/undone.ts', '1\n');
    commitAll();
    if (undo.length > 0) box.git(repo, ...undo);
    box.git(repo, 'checkout', '--quiet', 'main');
    write('pkg/main.ts', '1\n');
    commitAll();
    box.git(repo, 'merge', '--quiet', '--no-ff', '--no-edit', ...strategy, 'undone');

    expect(await commitPaths('b3..HEAD')).toEqual(['main.ts', 'undone.ts']);
    expect([...(await new GitHistoryReader().getCommitPaths(opened(''), 'b3..HEAD')).paths].sort())
      .toEqual(['pkg/main.ts', 'pkg/undone.ts']);
  });

  it('gets the same paths when git is set to print relative paths', async () => {
    box.git(repo, 'config', 'diff.relative', 'true');

    expect(await commitPaths('HEAD')).toEqual([...NAMES, 'notes.md'].sort());
  });
});
