/*
 * Independent verification of Redmine #46 (claude-qa).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { McpContextContainer } from '../composition';
import { handlePrepareContext } from '../tools/prepareContextTool';

// Each check starts ripgrep and git several times, which is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

type Evidence = { kind: string; relatedPath?: string };
type Output = { candidates: { path: string; evidence: Evidence[] }[]; warnings: string[] };

const TARGET = 'src/widgetAssembler.ts';
let root = '';
let container: McpContextContainer;

const write = (path: string, content: string) => writeFileSync(join(root, path), content);
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: root, stdio: 'pipe' });
const commit = (message: string) => { git('add', '-A'); git('commit', '-qm', message); };
const prepare = async (task = 'Fix widgetAssembler') => (await handlePrepareContext(container, { task })) as unknown as Output;
const targetEvidence = (output: Output) => output.candidates.find((c) => c.path === TARGET)?.evidence ?? [];

/** Document `docs/n<i>.md` is changed together with the target in `i` commits. */
const commitDocuments = (documents: number) => {
  for (let round = 1; round <= documents; round++) {
    write(TARGET, `export const widgetAssembler = ${round};\n`);
    for (let i = round; i <= documents; i++) write(`docs/n${i}.md`, `round ${round}\n`);
    commit(`round ${round}`);
  }
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa46-'));
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, 'docs'));
  git('init', '-q');
  container = createRepositoryContextContainer(root) as unknown as McpContextContainer;
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('#46 evidence limit', () => {
  it('leaves out the documents changed together least often', async () => {
    commitDocuments(7);
    const output = await prepare();

    // The kept items stay in the order they already had (contract 3.2), which is that of the paths.
    expect(targetEvidence(output).map((e) => e.relatedPath)).toEqual(['docs/n3.md', 'docs/n4.md', 'docs/n5.md', 'docs/n6.md', 'docs/n7.md']);
    expect(output.warnings.filter((w) => w.startsWith('RESULTS_TRUNCATED:'))).toHaveLength(1);
  });
});

describe('#46 one server answering several requests', () => {
  it('sees a new commit in the next request', async () => {
    write(TARGET, 'export const widgetAssembler = 1;\n');
    write('docs/memo.md', 'memo\n');
    expect(targetEvidence(await prepare())).toEqual([]);
    commit('first');

    expect(targetEvidence(await prepare())).toMatchObject([{ kind: 'gitCoChange', relatedPath: 'docs/memo.md' }]);
  });

  it('sees a changed .gitignore in the next request', async () => {
    write(TARGET, 'export const widgetAssembler = 1;\n');
    const paths = async () => (await prepare()).candidates.map((c) => c.path);
    expect(await paths()).toContain(TARGET);
    write('.gitignore', 'src/\n');
    expect(await paths()).not.toContain(TARGET);
  });

  it('does not mix requests that run at the same time', async () => {
    commitDocuments(3);
    write('src/invoicePrinter.ts', 'export const invoicePrinter = 1;\n');
    const tasks = ['Fix widgetAssembler', 'Fix invoicePrinter'];
    const alone = [await prepare(tasks[0]), await prepare(tasks[1])];

    expect(await Promise.all([...tasks, ...tasks].map((task) => prepare(task)))).toEqual([...alone, ...alone]);
  });
});
