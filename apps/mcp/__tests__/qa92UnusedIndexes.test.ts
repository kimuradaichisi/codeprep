/*
 * Independent verification of Redmine #92 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JsonSemanticIndexStore } from '../../../src/features/repository-context/infrastructure/filesystem/JsonSemanticIndexStore';
import { JsonStructuredKnowledgeIndexStore } from '../../../src/features/repository-context/infrastructure/filesystem/JsonStructuredKnowledgeIndexStore';
import { handleDiscoverEntryPointCandidates } from '../../desktop/EntryPointDiscoveryHandler';
import type { ProjectRegistryStore } from '../../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { createCliContainer } from '../../cli/composition';
import { createMcpContainer } from '../composition';
import { handleDiscoverEntryPoints } from '../tools/discoverEntryPointsTool';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

const TASK = 'refund order total';
const DIMENSIONS = 768;
const VECTOR = Array.from({ length: DIMENSIONS }, (_, i) => (i === 0 ? 1 : 0));
// Named nothing like the task: only a semantic index could make it a candidate.
const HIDDEN = 'src/zz.ts';

let root = '';
const write = (path: string, content: string) => writeFileSync(join(root, path), content);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa92-'));
  mkdirSync(join(root, 'src'));
  write('src/orderService.ts', 'export const refundOrder = (total: number) => total;\n');
  write('src/orderTotal.ts', 'export const orderTotal = 1;\n');
  write(HIDDEN, 'export const q = 1;\n');
  // An embedding server that answers, so that a semantic index would be used if it were read.
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ embeddings: [VECTOR] }))));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const placeIndexes = async (projectId: string) => {
  const dir = join(root, '.codeprep');
  const symbol = (relativePath: string) => ({
    entryId: `${projectId}:${relativePath}#sym:function:refundOrderTotal:1`, projectId, relativePath,
    kind: 'code-symbol' as const, symbolName: 'refundOrderTotal', symbolKind: 'function' as const,
    startLine: 1, endLine: 1, signature: 'refundOrderTotal()',
  });
  const entries = ['src/orderTotal.ts', HIDDEN].map(symbol);
  await new JsonStructuredKnowledgeIndexStore(dir).save({
    metadata: { projectId, indexedAt: '2026-01-01T00:00:00Z', schemaVersion: 1, totalEntries: 2, markdownSectionCount: 0, codeSymbolCount: 2 },
    entries,
  });
  await new JsonSemanticIndexStore(dir).save({
    metadata: {
      workspaceId: projectId, schemaVersion: 1, sourceKnowledgeSchemaVersion: 1, embeddingProvider: 'ollama',
      embeddingModel: 'nomic-embed-text', embeddingDimensions: DIMENSIONS, embeddingTextFormatVersion: 1,
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    },
    entries: [{ projectId, relativePath: HIDDEN, knowledgeEntryId: entries[1]!.entryId, knowledgeKind: 'code-symbol', vector: Float32Array.from(VECTOR) }],
  });
};

const results = async () => {
  const container = createCliContainer(root);
  const registry = { getByIds: async () => [container.project] } as unknown as ProjectRegistryStore;
  const cli = await container.prepareContextUseCase.execute({ task: TASK, maxCandidates: 10 });
  const mcp = await handleDiscoverEntryPoints(createMcpContainer(root), { task: TASK });
  const desktop = await handleDiscoverEntryPointCandidates(registry, { task: TASK, projectId: container.project.id, maxCandidates: 10 });
  return { cli, mcp, desktop };
};

describe('#92 an index under .codeprep is not read', () => {
  it('changes nothing for CLI, MCP and Desktop, and they agree', async () => {
    const before = await results();
    // Each entry point reads the index of its own project name.
    for (const id of ['cli-workspace', 'mcp-workspace']) await placeIndexes(id);
    const after = await results();
    expect({ cli: after.cli.candidates, confidence: after.cli.confidence }).toEqual({ cli: before.cli.candidates, confidence: before.cli.confidence });
    expect(after.mcp).toEqual(before.mcp);
    const paths = (list: readonly unknown[]) => (list as { relativePath?: string; path?: string }[]).map((c) => c.relativePath ?? c.path);
    expect(after.cli.confidence).toEqual(after.desktop.confidence);
    expect(after.mcp.confidence).toEqual(after.desktop.confidence);
    expect(paths(after.desktop.candidates)).toEqual(paths(after.mcp.candidates));
    expect(paths(after.desktop.candidates)).not.toContain(HIDDEN);
  });
});
