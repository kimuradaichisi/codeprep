import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { ProjectRegistryStore } from '../../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { handleDiscoverEntryPoints } from '../../mcp/tools/discoverEntryPointsTool';
import type { McpContextContainer } from '../../mcp/composition';
import { handleDiscoverEntryPointCandidates } from '../EntryPointDiscoveryHandler';

type Judged = {
  confidence?: { level: string; score: number };
  candidates: readonly { path?: string; relativePath?: string; supportScore?: number }[];
  enrichedCandidates?: readonly { supportScore: number }[];
};

const TASK = 'paymentTotal';

let root = '';
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-confidence-'));
  mkdirSync(join(root, 'src'));
  // One clear entry point with a test: the neighbours add support only when directory proximity is counted.
  writeFileSync(join(root, 'src', 'paymentTotal.ts'), 'export const paymentTotal = () => 1;\n');
  writeFileSync(join(root, 'src', 'paymentTotal.test.ts'), "import { paymentTotal } from './paymentTotal';\n");
  writeFileSync(join(root, 'src', 'unrelated.ts'), 'export const other = 2;\n');
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const paths = (result: Judged): readonly (string | undefined)[] =>
  result.candidates.map((c) => (c.relativePath ?? c.path)?.replace(/\\/g, '/'));

describe('entry point confidence', () => {
  it('is the same for Desktop and for the container that CLI and MCP share', async () => {
    const container = createRepositoryContextContainer(root);
    const registry = { getByIds: async () => [container.project] } as unknown as ProjectRegistryStore;

    const mcp = (await handleDiscoverEntryPoints(container as unknown as McpContextContainer, { task: TASK })) as unknown as Judged;
    const desktop = (await handleDiscoverEntryPointCandidates(registry, { task: TASK, projectId: container.project.id, maxCandidates: 10 })) as unknown as Judged;

    expect(mcp.confidence?.level).toBe('medium');
    expect(desktop.confidence).toEqual(mcp.confidence);
    expect(paths(desktop)).toEqual(paths(mcp));
    expect(desktop.enrichedCandidates?.map((c) => c.supportScore)).toEqual(mcp.candidates.map((c) => c.supportScore));
  });
});
