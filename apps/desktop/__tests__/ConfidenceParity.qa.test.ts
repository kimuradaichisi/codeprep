/*
 * Copyright 2026 CodePrep Contributors
 *
 * QA independent checks for #80: Desktop judges one request like CLI and MCP do.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { ProjectRegistryStore } from '../../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { handleDiscoverEntryPoints } from '../../mcp/tools/discoverEntryPointsTool';
import type { McpContextContainer } from '../../mcp/composition';
import { handleDiscoverEntryPointCandidates } from '../EntryPointDiscoveryHandler';
import { resolveTaskContextStrategy } from '../TaskContextStrategyResolver';

type Judged = {
  confidence?: { level: string; score: number; reasons: readonly string[] };
  suggestedPackStrategy?: string;
  candidates: readonly { path?: string; relativePath?: string }[];
};

// Neighbours, a Markdown link and history: every kind of recommendation has something to say.
const FILES: Readonly<Record<string, string>> = {
  'src/paymentTotal.ts': 'export const paymentTotal = () => 1;\n',
  'src/paymentTotal.test.ts': "import { paymentTotal } from './paymentTotal';\n",
  'src/ledger.ts': 'export const ledger = 2;\n',
  'docs/guide.md': '# Guide\n\n[paymentTotal](../src/paymentTotal.ts)\n',
  'docs/notes.md': 'unrelated other notes\n',
};
// One clear entry point, its test and a neighbour, without history or documents.
const PLAIN: readonly string[] = ['src/paymentTotal.ts', 'src/paymentTotal.test.ts'];
const TASKS = ['paymentTotal', 'Fix paymentTotal', 'src/paymentTotal.ts', 'ledger', 'unrelated other', 'nothingMatchesThis'];
const LIMITS = [undefined, 1, 3, 50];

let root = '';
let plain = '';
const write = (path: string, content: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
const git = (...args: string[]): void => {
  execFileSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@example.invalid', ...args], { cwd: root, stdio: 'ignore' });
};

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa80-'));
  Object.entries(FILES).forEach(([path, content]) => write(path, content));
  git('init');
  git('add', '.');
  git('commit', '-m', 'one');
  write('src/paymentTotal.ts', 'export const paymentTotal = () => 2;\n');
  write('src/ledger.ts', 'export const ledger = 3;\n');
  git('commit', '-am', 'two');
  plain = mkdtempSync(join(tmpdir(), 'codeprep-qa80-plain-'));
  mkdirSync(join(plain, 'src'));
  PLAIN.forEach((path) => writeFileSync(join(plain, path), FILES[path] ?? ''));
  writeFileSync(join(plain, 'src', 'unrelated.ts'), 'export const other = 2;\n');
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await rm(plain, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const paths = (result: Judged): readonly (string | undefined)[] =>
  result.candidates.map((c) => (c.relativePath ?? c.path)?.replace(/\\/g, '/'));

// The Task Context strategy takes no candidate limit: one run per workspace and task serves every limit.
const strategies = new Map<string, ReturnType<typeof resolveTaskContextStrategy>>();
const strategyFor = (...[registry, project, task]: Parameters<typeof resolveTaskContextStrategy>) => {
  const key = `${project.rootPath}\n${task}`;
  const known = strategies.get(key) ?? resolveTaskContextStrategy(registry, project, task);
  strategies.set(key, known);
  return known;
};

const judge = async (workspace: string, task: string, maxCandidates?: number) => {
  const container = createRepositoryContextContainer(workspace);
  const registry = { getByIds: async () => [container.project] } as unknown as ProjectRegistryStore;
  const mcp = (await handleDiscoverEntryPoints(container as unknown as McpContextContainer, { task, maxCandidates })) as unknown as Judged;
  const request = { task, projectId: container.project.id, maxCandidates };
  const desktop = (await handleDiscoverEntryPointCandidates(registry, request)) as unknown as Judged;
  const strategy = await strategyFor(registry, container.project, task);
  return { mcp, desktop, strategy };
};

const CASES = (['history', 'plain'] as const).flatMap((shape) =>
  TASKS.flatMap((task) => LIMITS.map((limit) => [shape, task, limit] as const)),
);

describe('#80 confidence parity (QA)', () => {
  it.each(CASES)(
    '%s workspace, %s (max %s): same confidence, strategy and order',
    async (shape, task, limit) => {
      const { mcp, desktop, strategy } = await judge(shape === 'plain' ? plain : root, task, limit);
      expect(desktop.confidence).toEqual(mcp.confidence);
      expect(desktop.suggestedPackStrategy).toBe(mcp.suggestedPackStrategy);
      expect(strategy).toBe(mcp.suggestedPackStrategy);
      const shared = Math.min(paths(desktop).length, paths(mcp).length);
      expect(paths(desktop).slice(0, shared)).toEqual(paths(mcp).slice(0, shared));
    },
    30_000,
  );
});
