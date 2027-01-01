import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SENSITIVE_EXCLUDED_PATTERNS } from '../../../../../shared/filesystem/defaultExcludes';
import { RipgrepClient, type ProcessRunner } from '../../search/RipgrepClient';
import { validateAndGetFiles } from '../../../application/context-pack/TaskContextExplorer';
import { RepositoryTargetResolver } from '../../../application/analysis/RepositoryTargetResolver';
import { listProjectFiles } from '../ProjectFileTree';

const SENSITIVE = SENSITIVE_EXCLUDED_PATTERNS.map((pattern) => pattern.replace('*', 'k'));
const KEPT = ['.env.example', 'a.ts'];

describe('sensitive files', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'codeprep-sensitive-'));
    for (const file of [...SENSITIVE, ...KEPT]) await writeFile(join(root, file), 'x');
  });
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  it.each([false, true])('are not listed (git repository: %s)', async (isRepository) => {
    if (isRepository) {
      execFileSync('git', ['init', '-q'], { cwd: root });
      execFileSync('git', ['add', '-f', '.env'], { cwd: root });
    }

    expect([...(await listProjectFiles(root))].sort()).toEqual(KEPT);
  });

  it('are refused with the reason when named', async () => {
    const project = { id: 'p', name: 'P', rootPath: root };
    const files = { list: async () => (await listProjectFiles(root)).map((relativePath) => ({ relativePath, size: 1 })) };

    await expect(validateAndGetFiles(project, files, ['.env'])).rejects.toThrow('excluded from repository analysis: .env');
    await expect(RepositoryTargetResolver.resolve('file', 'k.pem', project, files)).rejects.toThrow('excluded from repository analysis: k.pem');
  });

  it('leaves out of text search what .gitignore names outside git', async () => {
    await writeFile(join(root, '.gitignore'), 'notes.txt\n');
    const stdout = ['notes.txt', 'a.ts']
      .map((file) => JSON.stringify({ type: 'match', data: { path: { text: file }, line_number: 1, lines: { text: 'x' } } }))
      .join('\n');
    const runner: ProcessRunner = { run: async () => ({ stdout, stderr: '', exitCode: 0 }) };

    const result = await new RipgrepClient(runner).search({ id: 'p', name: 'P', rootPath: root }, 'x', 0);

    expect(result.matches.map((match) => match.relativePath)).toEqual(['a.ts']);
  });

  it('are dropped from text search results', async () => {
    const stdout = [...SENSITIVE, ...KEPT]
      .map((file) => JSON.stringify({ type: 'match', data: { path: { text: file }, line_number: 1, lines: { text: 'x' } } }))
      .join('\n');
    const runner: ProcessRunner = { run: async () => ({ stdout, stderr: '', exitCode: 0 }) };

    const result = await new RipgrepClient(runner).search({ id: 'p', name: 'P', rootPath: root }, 'x', 0);

    expect(result.matches.map((match) => match.relativePath).sort()).toEqual(KEPT);
  });
});
