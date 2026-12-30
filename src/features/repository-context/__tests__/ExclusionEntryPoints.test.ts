import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { listProjectFiles } from '../infrastructure/filesystem/ProjectFileTree';
import { ProjectScannerClient } from '../infrastructure/filesystem/ProjectScannerClient';
import { RipgrepClient, type ProcessRunner } from '../infrastructure/search/RipgrepClient';
import { GitChangedFilesReader } from '../infrastructure/git/GitChangedFilesReader';
import { GitHistoryReader } from '../infrastructure/git/GitHistoryReader';
import { GitMetadataClient } from '../infrastructure/git/GitMetadataClient';
import { VSCodeWorkspaceRepository } from '../../selection/infrastructure/VSCodeWorkspaceRepository';

vi.mock('vscode', () => ({
  workspace: {
    getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }),
    findFiles: vi.fn(),
    fs: { readFile: async (uri: { fsPath: string }) => (await import('node:fs/promises')).readFile(uri.fsPath) },
  },
  Uri: { file: (path: string) => ({ fsPath: path }) },
  RelativePattern: class {},
}));

const FILES: Readonly<Record<string, string>> = {
  '.gitignore': 'secret-notes.txt\nsrc/lit.ts\n/rooted\ngen/\n*.log\n!keep.log\n',
  'secret-notes.txt': '', 'src/lit.ts': '', 'x/src/lit.ts': '', 'rooted/c.ts': '', 'gen/a.ts': '',
  'a.log': '', 'keep.log': '', 'src/a.ts': '', '.env': '', 'k.pem': '',
  '.env.staging': '', '.env.production.local': '', '.env.example.local': '', 'x/.Env.Staging': '',
  'id_ecdsa': '', 's.jks': '', 'a.keystore': '', 'node_modules/x/.env.example': '',
  '.env.example': '', '.env.sample': '', '.env.template': '',
};
const SENSITIVE_ROOT = ['.env', '.env.staging', '.env.production.local', '.env.example.local', 'x/.Env.Staging', 'id_ecdsa', 's.jks', 'a.keystore', 'k.pem'];
const INCLUDED = ['.env.example', '.env.sample', '.env.template', '.gitignore', 'keep.log', 'src/a.ts', 'x/src/lit.ts'];

describe.each(['a git repository', 'a plain folder', 'a folder below a repository root'])('entry points in %s', (kind) => {
  let temp = '';
  afterEach(() => rm(temp, { recursive: true, force: true }));

  it('leave out the same files', async () => {
    temp = await mkdtemp(join(tmpdir(), 'codeprep-entries-'));
    const root = kind === 'a folder below a repository root' ? join(temp, 'sub') : temp;
    for (const [file, content] of Object.entries(FILES)) {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), content);
    }
    if (kind !== 'a plain folder') execFileSync('git', ['init', '-q'], { cwd: temp });
    const all = await walk(root, root);
    vi.mocked(vscode.workspace.findFiles).mockResolvedValue(all.map((file) => ({ fsPath: join(root, file) })) as never);
    const project = { id: 'p', name: 'P', rootPath: root };
    const stdout = all
      .map((file) => JSON.stringify({ type: 'match', data: { path: { text: file }, line_number: 1, lines: { text: 'x' } } }))
      .join('\n');
    const runner: ProcessRunner = { run: async () => ({ stdout, stderr: '', exitCode: 0 }) };

    const results = {
      list: await listProjectFiles(root),
      index: (await new ProjectScannerClient().scanProjectFiles(project)).map((file) => file.relativePath),
      search: (await new RipgrepClient(runner).search(project, 'x', 0)).matches.map((match) => match.relativePath),
      extension: await new VSCodeWorkspaceRepository(root).getAllFiles(),
    };

    for (const [entry, files] of Object.entries(results)) expect([...files].sort(), entry).toEqual(INCLUDED);
    if (kind !== 'a plain folder') await expectGitEntries(temp, root);
  });
});

async function walk(root: string, folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const found = await Promise.all(entries.filter((entry) => entry.name !== '.git').map((entry) => {
    const full = join(folder, entry.name);
    return entry.isDirectory() ? walk(root, full) : [relative(root, full).replace(/\\/g, '/')];
  }));
  return found.flat();
}

/** "Git diff" (untracked files) and then "Git commit", with the sensitive files forced into the commit. */
async function expectGitEntries(repository: string, root: string): Promise<void> {
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd });
  const project = { id: 'p', name: 'P', rootPath: root };
  git(repository, 'commit', '-qm', 'empty', '--allow-empty');
  const modified = (await new GitMetadataClient().getMetadata(project)).modifiedPaths;
  expect([...modified].sort(), 'git diff').toEqual(INCLUDED);
  const changed = (await new GitChangedFilesReader().list(root, { mode: 'working' })).paths;
  expect([...changed].sort(), 'changed files').toEqual(INCLUDED);

  git(root, 'add', '.');
  git(root, 'add', '-f', ...SENSITIVE_ROOT);
  git(repository, 'commit', '-qm', 'all');
  const committed = (await new GitHistoryReader().getCommitPaths(project, 'HEAD')).paths;
  const prefix = repository === root ? '' : 'sub/';
  expect([...committed].sort(), 'git commit').toEqual(INCLUDED.map((file) => prefix + file));
}
