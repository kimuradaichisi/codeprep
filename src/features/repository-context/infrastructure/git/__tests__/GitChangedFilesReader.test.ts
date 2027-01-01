import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ProcessOutput, ProcessRunner } from '../../search/RipgrepClient';
import { GitChangedFilesReader, isSafeGitRef, splitNulSeparated } from '../GitChangedFilesReader';

const ok = (stdout = ''): ProcessOutput => ({ stdout, stderr: '', exitCode: 0 });
const fail = (stderr = ''): ProcessOutput => ({ stdout: '', stderr, exitCode: 1 });

const fakeRunner = (respond: (args: readonly string[]) => ProcessOutput): ProcessRunner & { calls: string[][] } => {
  const calls: string[][] = [];
  return { calls, run: vi.fn(async (_cmd: string, args: readonly string[]) => { calls.push([...args]); return respond(args); }) };
};

describe('GitChangedFilesReader (fake git)', () => {
  it('rejects unsafe base refs before running git diff', async () => {
    const runner = fakeRunner(() => ok());
    await expect(new GitChangedFilesReader(runner).list('C:/repo', { mode: 'base', baseRef: '--output=x' })).rejects.toThrow('Invalid base branch name');
    expect(runner.calls).toEqual([]);
  });

  it('reports a clear error when no base branch exists', async () => {
    const runner = fakeRunner(() => fail());
    await expect(new GitChangedFilesReader(runner).list('C:/repo', { mode: 'base' })).rejects.toThrow('No base branch was found');
  });

  it('maps "not a git repository" to a friendly message', async () => {
    const runner = fakeRunner(args => args[0] === 'rev-parse' ? fail() : fail('fatal: not a git repository (or any parent)'));
    await expect(new GitChangedFilesReader(runner).list('C:/x', { mode: 'working' })).rejects.toThrow('This project is not a git repository.');
  });

  it('uses the empty tree when the repository has no commits', async () => {
    const runner = fakeRunner(args => args[0] === 'rev-parse' ? fail() : ok('a.ts\0'));
    const result = await new GitChangedFilesReader(runner).list('C:/repo', { mode: 'working' });
    expect(result).toEqual({ paths: ['a.ts'], comparedTo: 'empty tree (no commits)' });
    expect(runner.calls.some(call => call.includes('4b825dc642cb6eb9a060e54bf8d69288fbee4904'))).toBe(true);
  });
});

describe('helpers', () => {
  it('validates git refs', () => {
    expect(isSafeGitRef('main')).toBe(true);
    expect(isSafeGitRef('origin/feature/x-1.2')).toBe(true);
    expect(isSafeGitRef('-x')).toBe(false);
    expect(isSafeGitRef('a..b')).toBe(false);
    expect(isSafeGitRef('a b')).toBe(false);
  });

  it('splits NUL separated output', () => {
    expect(splitNulSeparated('a.ts\0b c.ts\0\0')).toEqual(['a.ts', 'b c.ts']);
    expect(splitNulSeparated('')).toEqual([]);
  });
});

const hasGit = (): boolean => {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
};

const git = (cwd: string, ...args: string[]): void => {
  execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, stdio: 'ignore' });
};

describe.runIf(hasGit())('GitChangedFilesReader (real git)', { timeout: 30_000 }, () => {
  it('lists uncommitted and branch changes relative to a project subfolder', async () => {
    const base = await mkdtemp(join(tmpdir(), 'codeprep-git-'));
    try {
      const project = join(base, 'packages', 'app');
      await mkdir(join(project, 'src'), { recursive: true });
      await writeFile(join(project, 'src', 'keep.ts'), 'keep');
      await writeFile(join(project, 'src', 'gone.ts'), 'gone');
      await writeFile(join(base, 'root.txt'), 'root');
      git(base, 'init', '-q', '-b', 'main');
      git(base, 'add', '.');
      git(base, 'commit', '-q', '-m', 'init');
      git(base, 'checkout', '-q', '-b', 'feature');
      await writeFile(join(project, 'src', 'committed.ts'), 'c');
      git(base, 'add', '.');
      git(base, 'commit', '-q', '-m', 'feature');
      await writeFile(join(project, 'src', 'keep.ts'), 'changed');
      await writeFile(join(project, 'src', '設計.md'), 'new');
      await writeFile(join(base, 'root.txt'), 'changed root');
      await unlink(join(project, 'src', 'gone.ts'));

      const reader = new GitChangedFilesReader();
      const working = await reader.list(project, { mode: 'working' });
      expect(working).toEqual({ paths: ['src/keep.ts', 'src/設計.md'], comparedTo: 'HEAD' });

      const branch = await reader.list(project, { mode: 'base' });
      expect(branch).toEqual({ paths: ['src/committed.ts', 'src/keep.ts', 'src/設計.md'], comparedTo: 'main' });
    } finally {
      await rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
