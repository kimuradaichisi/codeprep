import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GitHistoryReader } from '../GitHistoryReader';
import { createSandbox, slashes, type Sandbox } from './hostileRepository';

vi.mock('vscode', () => ({}));
// Each case starts git, and the fixture starts it many times.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let box: Sandbox;
let repo = '';
let secondCommit = '';

const commit = (name: string): string => {
  writeFileSync(join(repo, name), `${name}\n`);
  box.git(repo, 'add', '.');
  box.git(repo, 'commit', '--quiet', '-m', name);
  return box.git(repo, 'rev-parse', 'HEAD').trim();
};

const commitPaths = (ref: string) =>
  new GitHistoryReader().getCommitPaths({ id: 'p', name: 'P', rootPath: repo }, ref);

beforeAll(() => {
  box = createSandbox();
  repo = box.repository('repo');
  secondCommit = commit('b.txt');
  box.git(repo, 'branch', 'side');
  box.git(repo, 'tag', 'v1');
  commit('c.txt');
});

afterAll(() => box.dispose());

describe('GitHistoryReader.getCommitPaths', () => {
  it('never reads the ref as a git option', async () => {
    const written = slashes(join(box.root, 'written.txt'));

    const result = await commitPaths(`--output=${written}`);

    expect(existsSync(written)).toBe(false);
    expect(result.paths).toEqual([]);
    expect(result.warning?.kind).toBe('gitFailure');
  });

  it.each([
    ['HEAD', ['c.txt']],
    ['side', ['b.txt']],
    ['v1', ['b.txt']],
    ['HEAD~1', ['b.txt']],
    ['HEAD~2..HEAD', ['c.txt', 'b.txt']],
  ])('reads the paths of %s', async (ref, paths) => {
    expect(await commitPaths(ref)).toEqual({ paths });
  });

  it('reads the paths of a full and an abbreviated hash', async () => {
    expect(await commitPaths(secondCommit)).toEqual({ paths: ['b.txt'] });
    expect(await commitPaths(secondCommit.slice(0, 10))).toEqual({ paths: ['b.txt'] });
  });

  it('returns a warning for a ref that does not exist', async () => {
    const result = await commitPaths('no-such-ref');

    expect(result.paths).toEqual([]);
    expect(result.warning?.kind).toBe('gitFailure');
  });
});
