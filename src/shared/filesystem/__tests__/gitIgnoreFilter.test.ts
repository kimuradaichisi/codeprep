import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tryGitIgnoreFilter } from '../gitIgnoredFiles';

const FILES: Readonly<Record<string, string>> = {
  '.gitignore': 'secret-notes.txt\nsrc/lit.ts\n/rooted\ngen/\n*.log\n!keep.log\ntracked.txt\n',
  'sub/.gitignore': 'local.txt\n',
  'secret-notes.txt': '', 'src/lit.ts': '', 'x/src/lit.ts': '', 'rooted/c.ts': '', 'gen/a.ts': '',
  'a.log': '', 'keep.log': '', 'tracked.txt': '', 'sub/local.txt': '', 'local.txt': '',
};

describe('tryGitIgnoreFilter', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'codeprep-ignored-'));
    for (const [file, content] of Object.entries(FILES)) {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), content);
    }
  });
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  it('ignores what git ignores, including ! lines, nested .gitignore files and tracked files', async () => {
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['add', '-f', 'tracked.txt'], { cwd: root });

    const isIgnored = await tryGitIgnoreFilter(root);

    expect(Object.keys(FILES).filter((file) => isIgnored?.(file)).sort()).toEqual(
      ['a.log', 'gen/a.ts', 'rooted/c.ts', 'secret-notes.txt', 'src/lit.ts', 'sub/local.txt'],
    );
  });

  it('gives no answer outside a git repository, or when git fails there', async () => {
    expect(await tryGitIgnoreFilter(root)).toBeUndefined();
    await writeFile(join(root, '.git'), 'gitdir: missing');
    expect(await tryGitIgnoreFilter(root)).toBeUndefined();
  });
});
