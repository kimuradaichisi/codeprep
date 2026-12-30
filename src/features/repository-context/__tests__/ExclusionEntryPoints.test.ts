import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { listProjectFiles } from '../infrastructure/filesystem/ProjectFileTree';
import { ProjectScannerClient } from '../infrastructure/filesystem/ProjectScannerClient';
import { RipgrepClient, type ProcessRunner } from '../infrastructure/search/RipgrepClient';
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
};
const INCLUDED = ['.gitignore', 'keep.log', 'src/a.ts', 'x/src/lit.ts'];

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
