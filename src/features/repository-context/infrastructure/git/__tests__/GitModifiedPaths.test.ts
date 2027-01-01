import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GitMetadataClient } from '../GitMetadataClient';

describe('modified paths from a real repository', () => {
  let root = '';
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root });
  const write = async (file: string, content = 'x') => {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), content);
  };
  const modified = async (folder = '') => {
    const metadata = await new GitMetadataClient().getMetadata({ id: 'p', name: 'P', rootPath: join(root, folder) });
    return [...metadata.modifiedPaths].sort();
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'codeprep-status-'));
    git('init', '-q');
    for (const file of ['pkg/src/plain.ts', 'gone.ts', 'old name.ts']) await write(file, file);
    git('add', '.');
    git('commit', '-qm', 'init');
    await write('pkg/src/plain.ts', 'changed');
    await rm(join(root, 'gone.ts'));
    git('mv', 'old name.ts', 'new name.ts');
    for (const file of ['with space.ts', '日本語/メモ.ts', 'pkg/logs/keep.log']) await write(file);
  });
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  it('names files as they are, lists the files of new folders and keeps renames and deletions', async () => {
    expect(await modified()).toEqual(
      ['gone.ts', 'new name.ts', 'pkg/logs/keep.log', 'pkg/src/plain.ts', 'with space.ts', '日本語/メモ.ts'].sort(),
    );
  });

  it('answers relative to an opened folder below the repository root', async () => {
    expect(await modified('pkg')).toEqual(['logs/keep.log', 'src/plain.ts']);
  });

  it('gets recent paths relative to the opened folder, and none from outside', async () => {
    const metadata = await new GitMetadataClient().getMetadata({ id: 'p', name: 'P', rootPath: join(root, 'pkg') });

    expect(metadata.recentPaths).toEqual(['src/plain.ts']);
  });

  it('reports the changed files of a repository without a commit, with no warning', async () => {
    await rm(join(root, '.git'), { recursive: true, force: true });
    git('init', '-q');

    const metadata = await new GitMetadataClient().getMetadata({ id: 'p', name: 'P', rootPath: join(root, 'pkg') });

    expect(metadata).toEqual({ modifiedPaths: expect.arrayContaining(['src/plain.ts']), recentPaths: [] });
  });
});
