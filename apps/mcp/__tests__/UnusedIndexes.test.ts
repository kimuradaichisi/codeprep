/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { createMcpContainer } from '../composition';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { handlePrepareContext } from '../tools/prepareContextTool';
import { handleWorkspaceStatus } from '../tools/workspaceStatusTool';
import { runContextCommand } from '../../cli/commands/contextCommand';
import { runStatusCommand } from '../../cli/commands/statusCommand';

const TASK = 'Fix payment retry policy';

/** An index that names a symbol for a candidate, which would add evidence if discovery read it. */
async function writeIndexes(ws: string, projectId: string): Promise<void> {
  const entry = {
    entryId: 'e1', projectId, relativePath: 'src/payment/RetryPolicy.ts', kind: 'code-symbol',
    symbolName: 'paymentRetry', symbolKind: 'function', startLine: 1, endLine: 1, signature: 'paymentRetry()',
  };
  const metadata = { projectId, indexedAt: '2026-01-01T00:00:00Z', schemaVersion: 1, totalEntries: 1, markdownSectionCount: 0, codeSymbolCount: 1 };
  await mkdir(join(ws, '.codeprep'), { recursive: true });
  await writeFile(join(ws, '.codeprep', `${projectId}.knowledge.json`), JSON.stringify({ metadata, entries: [entry] }));
}

describe('indexes under .codeprep (#92)', { timeout: 30000 }, () => {
  let ws: string;

  beforeAll(async () => {
    ws = await mkdtemp(join(tmpdir(), 'codeprep-index-'));
    await mkdir(join(ws, 'src/payment'), { recursive: true });
    await writeFile(join(ws, 'src/payment/RetryPolicy.ts'), 'export function paymentRetry() { return 3; }\n');
    await writeFile(join(ws, 'src/payment/use.ts'), "import { paymentRetry } from './RetryPolicy';\npaymentRetry();\n");
  });

  afterAll(async () => {
    await rm(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  const mcp = async () => {
    const { candidates, confidence } = await handlePrepareContext(createMcpContainer(ws), { task: TASK });
    return { candidates, confidence };
  };
  const cli = async () => {
    const res = await runContextCommand({ task: TASK, workspace: ws, format: 'json', pack: false, quiet: true }, () => createRepositoryContextContainer(ws, 'cli-workspace'));
    if (!('schemaVersion' in res) || res.schemaVersion !== '1') throw new Error('unexpected CLI result');
    return { candidates: res.result.candidates, confidence: res.result.confidence };
  };
  const statuses = async () => ({
    mcp: await handleWorkspaceStatus(createMcpContainer(ws)),
    cli: await runStatusCommand({ workspace: ws, quiet: true }, () => createRepositoryContextContainer(ws, 'cli-workspace')),
  });

  it('does not change the candidates or the confidence, and status still reports the index', async () => {
    const before = { mcp: await mcp(), cli: await cli(), status: await statuses() };
    expect(before.mcp.candidates).not.toHaveLength(0);
    // Each entry point names its project for itself, so each reads its own index file.
    await writeIndexes(ws, createMcpContainer(ws).project.id);
    await writeIndexes(ws, 'cli-workspace');

    expect(await mcp()).toEqual(before.mcp);
    expect(await cli()).toEqual(before.cli);
    const after = await statuses();
    expect(after.mcp).toEqual({ ...before.status.mcp, knowledgeIndex: 'ready' });
    expect(after.cli).toEqual({ ...before.status.cli, knowledgeIndex: 'ready' });
    expect(before.status.mcp.knowledgeIndex).toBe('missing');
  });
});
