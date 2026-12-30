import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listProjectFiles } from '../../infrastructure/filesystem/ProjectFileTree';
import { readProjectFile } from '../../infrastructure/filesystem/ProjectFileContentReader';
import { DiscoverEntryPointCandidatesUseCase } from '../discovery/DiscoverEntryPointCandidatesUseCase';
import { rankFullText } from '../discovery/rankFullText';
import type { FileContentPort, ProjectFilePort } from '../ports';

let root = '';
const project = () => ({ id: 'p', name: 'P', rootPath: root });
const files: ProjectFilePort = { list: async (p) => (await listProjectFiles(p.rootPath)).map((relativePath) => ({ relativePath, size: 1 })) };
const fileContent: FileContentPort = { canRead: async () => true, read: readProjectFile };
const write = async (file: string, content: string) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), content);
};
const found = async (task: string, content = fileContent) =>
  (await rankFullText({ files, fileContent: content }, [project()], task)).map((hit) => hit.relativePath);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'codeprep-fulltext-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('full-text search for candidates', () => {
  it('puts the file that holds the rare word, and holds it often, first', async () => {
    await write('src/a.ts', 'value value');
    await write('src/b.ts', 'value retryBudget retryBudget');
    await write('src/c.ts', 'value budget');

    expect(await found('retry budget value')).toEqual(['src/b.ts', 'src/c.ts', 'src/a.ts']);
  });

  it('finds a task written in Japanese only', async () => {
    await write('src/limit.ts', '// トークンの上限を超えた場合');
    await write('src/other.ts', '// 画面の表示');

    expect(await found('上限を直す')).toEqual(['src/limit.ts']);
  });

  it('returns nothing for an empty workspace or a task of stop words', async () => {
    expect(await found('retry budget')).toEqual([]);
    await write('src/a.ts', 'the value');
    expect(await found('the and of')).toEqual([]);
  });

  it('keeps going when a file cannot be read, and finds it by its name', async () => {
    await write('src/retry.ts', 'x');
    await write('src/b.ts', 'retry');
    const broken: FileContentPort = {
      ...fileContent,
      read: async (p, path) => {
        if (path === 'src/retry.ts') throw new Error('unreadable');
        return fileContent.read(p, path);
      },
    };

    expect([...(await found('retry', broken))].sort()).toEqual(['src/b.ts', 'src/retry.ts']);
  });

  it.each([false, true])('never reads an excluded file (git repository: %s)', async (isRepository) => {
    if (isRepository) execFileSync('git', ['init', '-q'], { cwd: root });
    await write('.gitignore', 'ignored.ts\n');
    for (const file of ['.env', 'k.pem', 'ignored.ts', 'node_modules/x/a.ts', 'src/a.ts']) await write(file, 'retryBudget');
    const read: string[] = [];
    const watched: FileContentPort = { ...fileContent, read: (p, path) => (read.push(path), fileContent.read(p, path)) };

    expect(await found('retryBudget', watched)).toEqual(['src/a.ts']);
    expect([...read].sort()).toEqual(['.gitignore', 'src/a.ts']);
  });

  it('adds what only the text holds, with its reason, and gives the same answer every time', async () => {
    await write('src/engine.ts', '// the retry budget is used up');
    await write('src/retry.ts', 'export const a = 1;');
    const useCase = new DiscoverEntryPointCandidatesUseCase({ projects: { getByIds: async () => [project()] }, files, fileContent });
    const run = async () => (await useCase.execute({ task: 'retry budget', projectIds: ['p'] })).candidates;

    const first = await run();

    expect(first.find((c) => c.relativePath === 'src/engine.ts')).toMatchObject({ reasons: ['lexicalMatch'], score: 35 });
    expect(first.find((c) => c.relativePath === 'src/retry.ts')?.reasons).not.toContain('lexicalMatch');
    expect(await run()).toEqual(first);
  });
});
