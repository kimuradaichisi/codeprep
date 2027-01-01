import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listProjectFiles } from '../../infrastructure/filesystem/ProjectFileTree';
import { readProjectFile, readProjectFileHead } from '../../infrastructure/filesystem/ProjectFileContentReader';
import { DiscoverEntryPointCandidatesUseCase } from '../discovery/DiscoverEntryPointCandidatesUseCase';
import { rankFullText } from '../discovery/rankFullText';
import type { FileContentPort, FileHeadPort, ProjectFilePort } from '../ports';

let root = '';
const project = () => ({ id: 'p', name: 'P', rootPath: root });
const files: ProjectFilePort = { list: async (p) => (await listProjectFiles(p.rootPath)).map((relativePath) => ({ relativePath, size: 1 })) };
const fileContent: FileContentPort = { canRead: async () => true, read: readProjectFile };
const fileHead: FileHeadPort = { readHead: readProjectFileHead };
const write = async (file: string, content: string | Uint8Array) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), content);
};
const found = async (task: string, heads = fileHead) =>
  (await rankFullText({ files, fileHead: heads }, [project()], task)).map((hit) => hit.relativePath);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'codeprep-fulltext-'));
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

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
    const broken: FileHeadPort = {
      readHead: async (p, path, max) => {
        if (path === 'src/retry.ts') throw new Error('unreadable');
        return fileHead.readHead(p, path, max);
      },
    };

    expect([...(await found('retry', broken))].sort()).toEqual(['src/b.ts', 'src/retry.ts']);
  });

  it.each([false, true])('never reads an excluded file (git repository: %s)', async (isRepository) => {
    if (isRepository) execFileSync('git', ['init', '-q'], { cwd: root });
    await write('.gitignore', 'ignored.ts\n');
    for (const file of ['.env', 'k.pem', 'ignored.ts', 'node_modules/x/a.ts', 'src/a.ts']) await write(file, 'retryBudget');
    const read: string[] = [];
    const watched: FileHeadPort = { readHead: (p, path, max) => (read.push(path), fileHead.readHead(p, path, max)) };

    expect(await found('retryBudget', watched)).toEqual(['src/a.ts']);
    expect([...read].sort()).toEqual(['.gitignore', 'src/a.ts']);
  });

  it('gives the event loop a turn only after working for a while, not after every batch', async () => {
    const many: ProjectFilePort = { list: async () => Array.from({ length: 3200 }, (_, i) => ({ relativePath: `f${i}.ts`, size: 1 })) };
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const turns = vi.spyOn(globalThis, 'setTimeout');
    const search = (msPerFile: number) =>
      rankFullText({ files: many, fileHead: { readHead: async () => ((now += msPerFile), undefined) } }, [project()], 'retry');

    await search(0);
    expect(turns).not.toHaveBeenCalled();
    await search(1);
    // 100 batches of 32 ms each: a turn after every second one.
    expect(turns).toHaveBeenCalledTimes(50);
    clock.mockRestore();
    turns.mockRestore();
  });

  it('reads only the start of a large file', async () => {
    await write('data.csv', `alpha ${'x '.repeat(200_000)} omega`);

    expect(await found('alpha')).toEqual(['data.csv']);
    expect(await found('omega')).toEqual([]);
    expect(await readProjectFileHead(project(), 'data.csv', 240_000)).toHaveLength(240_000);
  });

  it('does not fail when the limit cuts a character in two', async () => {
    await write('a.txt', `上限 ${'あ'.repeat(90_000)}`);

    expect(await found('上限')).toEqual(['a.txt']);
  });

  it('searches only the path of a binary file', async () => {
    await write('retry.bin', Buffer.from('\0 retryBudget'));

    expect(await found('budget')).toEqual([]);
    expect(await found('retry')).toEqual(['retry.bin']);
  });

  it('reads nothing through a link that leads out of the folder', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'codeprep-outside-'));
    await writeFile(join(outside, 'secret.ts'), 'retryBudget');
    await symlink(outside, join(root, 'link'), 'junction');

    expect(await readProjectFileHead(project(), 'link/secret.ts', 100)).toBeUndefined();
    await rm(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('adds what only the text holds, with its reason, and gives the same answer every time', async () => {
    await write('src/engine.ts', '// the retry budget is used up');
    await write('src/retry.ts', 'export const a = 1;');
    const useCase = new DiscoverEntryPointCandidatesUseCase({ projects: { getByIds: async () => [project()] }, files, fileContent, fileHead });
    const run = async () => (await useCase.execute({ task: 'retry budget', projectIds: ['p'] })).candidates;

    const first = await run();

    expect(first.find((c) => c.relativePath === 'src/engine.ts')).toMatchObject({ reasons: ['lexicalMatch'], score: 35 });
    expect(first.find((c) => c.relativePath === 'src/retry.ts')?.reasons).not.toContain('lexicalMatch');
    expect(await run()).toEqual(first);
  });
});
