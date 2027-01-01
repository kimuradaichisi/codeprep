/*
 * Additional verification of Redmine #92 (claude-qa): other index contents, pack and status.
 */
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JsonStructuredKnowledgeIndexStore } from '../../../src/features/repository-context/infrastructure/filesystem/JsonStructuredKnowledgeIndexStore';
import { createCliContainer } from '../../cli/composition';
import { runStatusCommand } from '../../cli/commands/statusCommand';
import { createMcpContainer } from '../composition';
import { handleBuildContextPack } from '../tools/buildContextPackTool';
import { handleDiscoverEntryPoints } from '../tools/discoverEntryPointsTool';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa92b-'));
  mkdirSync(join(root, 'docs'));
  mkdirSync(join(root, 'lib'));
  writeFileSync(join(root, 'lib', 'invoice.ts'), 'export class Invoice { print() { return 1; } }\n');
  writeFileSync(join(root, 'lib', 'tax.ts'), 'export const rate = 0.1;\n');
  writeFileSync(join(root, 'docs', 'billing.md'), '# Billing\n\nHow an invoice is printed.\n');
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

// Each entry point reads the index of its own project name, so one is placed for each.
const PROJECT_IDS = ['mcp-workspace', 'cli-workspace'];
const indexOf = (projectId: string) =>
  new JsonStructuredKnowledgeIndexStore(join(root, '.codeprep')).save({
    metadata: { projectId, indexedAt: '2026-01-01T00:00:00Z', schemaVersion: 1, totalEntries: 2, markdownSectionCount: 0, codeSymbolCount: 2 },
    entries: ['print', 'printInvoice'].map((symbolName) => ({
      entryId: `${projectId}:lib/invoice.ts#sym:method:${symbolName}:1`, projectId, relativePath: 'lib/invoice.ts',
      kind: 'code-symbol' as const, symbolName, symbolKind: 'method' as const, containerName: 'Invoice',
      startLine: 1, endLine: 1, signature: `${symbolName}()`,
    })),
  });
const index = async () => {
  for (const id of PROJECT_IDS) await indexOf(id);
};

const discovery = async () => {
  const container = createCliContainer(root);
  const mcp = createMcpContainer(root);
  const found = await handleDiscoverEntryPoints(mcp, { task: 'print invoice' });
  const pack = (await handleBuildContextPack(mcp, { task: 'print invoice', selectedEntryPoints: ['lib/invoice.ts'] })) as { content: string };
  const prepared = await container.prepareContextUseCase.execute({ task: 'print invoice', maxCandidates: 10 });
  return { found, content: pack.content, candidates: prepared.candidates, confidence: prepared.confidence };
};

const status = async () => {
  const result = await runStatusCommand({ workspace: root, quiet: true, output: join(root, '..', `${process.pid}-qa92-status.json`) });
  return { ...result, workspaceRoot: undefined };
};

describe('#92 more', () => {
  it('uses nothing from a knowledge index alone', async () => {
    const before = await discovery();
    await index();
    expect(await discovery()).toEqual(before);
  });

  it('is not disturbed by a damaged index', async () => {
    const before = await discovery();
    mkdirSync(join(root, '.codeprep'));
    for (const name of PROJECT_IDS.flatMap((id) => [`${id}.knowledge.json`, `${id}.semantic.json`])) appendFileSync(join(root, '.codeprep', name), '{broken');
    expect(await discovery()).toEqual(before);
  });

  // Printed so that the same output can be compared between the versions before and after the fix.
  it('prints the status with and without an index', async () => {
    const without = await status();
    await index();
    const withIndex = await status();
    process.stdout.write(`QA92STATUS ${JSON.stringify({ without, withIndex })}\n`);
    expect(withIndex).not.toEqual(without);
  });
});
