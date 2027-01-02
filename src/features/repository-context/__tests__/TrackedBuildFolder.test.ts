import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_EXCLUDED_PATTERNS } from '../../../shared/filesystem/defaultExcludes';
import { listProjectFiles } from '../infrastructure/filesystem/ProjectFileTree';
import { ProjectScannerClient } from '../infrastructure/filesystem/ProjectScannerClient';
import { RipgrepClient } from '../infrastructure/search/RipgrepClient';

const TRACKED = ['build/plugin.ts', 'pkg/build/deep/helper.ts', 'src/app.ts'];
const UNTRACKED = ['build/output.js', 'other/build/bundle.js'];
// Tracked, but left out by a rule other than `build`.
const OTHER_RULES = ['build/dist/out.js', 'build/.env'];

let root = '';
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
const write = async (path: string) => {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), 'order\n');
};

// The same excludes as a registered project has.
const seen = async () => {
  const project = { id: 'p', name: 'P', rootPath: root, excludePatterns: [...DEFAULT_EXCLUDED_PATTERNS, '.git'] };
  const search = await new RipgrepClient().search(project, 'order', 0, 'files');
  const scanned = await new ProjectScannerClient().scanProjectFiles(project);
  const sorted = (paths: readonly string[]) => [...paths].sort();
  return {
    list: sorted(await listProjectFiles(root)),
    scan: sorted(scanned.map((file) => file.relativePath)),
    search: sorted(search.matches.map((match) => match.relativePath)),
  };
};
const all = (paths: readonly string[]) => ({ list: paths, scan: paths, search: paths });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'codeprep-build-'));
  for (const path of [...TRACKED, ...UNTRACKED, ...OTHER_RULES]) await write(path);
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('a build folder', () => {
  it('is read where git tracks it, and only the tracked files', async () => {
    git('init', '-q');
    git('add', '-f', ...TRACKED, ...OTHER_RULES);

    await expect(seen()).resolves.toEqual(all(TRACKED));
  });

  it('stays left out in a folder git does not manage', async () => {
    await expect(seen()).resolves.toEqual(all(['src/app.ts']));
  });

  it('stays left out when git tracks nothing in it', async () => {
    git('init', '-q');
    git('add', 'src/app.ts');

    await expect(seen()).resolves.toEqual(all(['src/app.ts']));
  });
});
