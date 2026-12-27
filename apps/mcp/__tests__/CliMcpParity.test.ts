// apps/mcp/__tests__/CliMcpParity.test.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi } from 'vitest';
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { PrepareContextResult } from '../../../src/features/repository-context/application/context-pack/PrepareTaskContextUseCase';
import type { McpContextContainer } from '../composition';
import { runContextCommand } from '../../cli/commands/contextCommand';
import { runStatusCommand } from '../../cli/commands/statusCommand';
import type { CliContextResult } from '../../cli/types';
import { handlePrepareContext } from '../tools/prepareContextTool';
import { handleWorkspaceStatus } from '../tools/workspaceStatusTool';

describe('CLI / MCP Parity Oracle', () => {
  it('achieves 100% semantic parity between CLI output and MCP result for V1 prepare context', async () => {
    const sharedPrepareResult: PrepareContextResult = {
      task: 'Fix payment retry policy',
      candidates: [
        {
          candidate: {
            projectId: 'test-p',
            relativePath: 'src/payment/RetryPolicy.ts',
            score: 95,
            reasons: ['exactFilenameMatch'],
            matchedTerms: ['retry', 'policy'],
          },
          supportScore: 50,
          evidence: [],
        },
      ],
      confidence: {
        level: 'high',
        score: 0.95,
        reasons: ['strongExactMatch'],
      },
      decision: {
        decision: 'AUTO_FAST_PACK',
        strategy: 'fast',
        requiresSelection: false,
        autoSelectedEntryPoints: ['src/payment/RetryPolicy.ts'],
      },
      contextPack: {
        manifest: {
          projectId: 'test-p',
          task: 'Fix payment retry policy',
          entryPoints: ['src/payment/RetryPolicy.ts'],
          entries: [],
          budget: { bytes: 256, estimatedTokens: 64, limit: 40000, withinLimit: true },
        },
        content: '# RetryPolicy Context Pack',
        warnings: [],
      },
      warnings: ['RIPGREP_FAILED: Ripgrep search could not be completed.'],
    };

    const prepareExecute = vi.fn().mockResolvedValue(sharedPrepareResult);
    const sharedContainer = {
      project: { id: 'test-p', name: 'Test', rootPath: 'D:/test-ws', excludePatterns: [] },
      prepareContextUseCase: { execute: prepareExecute },
      checkStatus: vi.fn(),
    } as unknown as McpContextContainer & RepositoryContextContainer;

    const mcpRes = await handlePrepareContext(sharedContainer, {
      task: 'Fix payment retry policy',
      strategy: 'fast',
    });

    const cliRes = (await runContextCommand(
      { task: 'Fix payment retry policy', workspace: 'D:/test-ws', format: 'json', pack: true, quiet: true },
      () => sharedContainer
    )) as CliContextResult;

    expect(cliRes.schemaVersion).toBe('1');
    if (cliRes.schemaVersion === '1') {
      expect(cliRes.task).toBe(mcpRes.task);
      expect(cliRes.result.decision).toBe(mcpRes.decision);
      expect(cliRes.result.requiresSelection).toBe(mcpRes.requiresSelection);
      expect(cliRes.result.strategy).toBe(mcpRes.strategy);
      expect(cliRes.result.confidence).toEqual(mcpRes.confidence);
      expect(cliRes.result.candidates).toEqual(mcpRes.candidates);
      expect(cliRes.result.contextPack).toEqual(mcpRes.contextPack);
      expect(cliRes.warnings).toEqual(mcpRes.warnings);
    }
  });

  it('achieves 100% semantic parity for workspace status between CLI and MCP', async () => {
    const mockStatusResult = {
      workspaceRoot: 'D:/test-ws',
      workspaceBound: true,
      repositoryIndex: 'ready' as const,
      knowledgeIndex: 'ready' as const,
      semanticIndex: 'ready' as const,
      textSearch: 'ready' as const,
      diagnostics: [],
    };

    const mockContainer = {
      project: { id: 'test-p', name: 'Test', rootPath: 'D:/test-ws', excludePatterns: [] },
      filesPort: { list: vi.fn().mockResolvedValue([{ relativePath: 'a.ts' }]) } as unknown as import('../../../src/features/repository-context/application/ports').ProjectFilePort,
      structuredKnowledgeStore: { load: vi.fn().mockResolvedValue({ nodes: [] }) } as unknown as import('../../../src/features/repository-context/application/indexing/structuredKnowledgePorts').StructuredKnowledgeIndexStore,
      semanticStore: { load: vi.fn().mockResolvedValue({ embeddings: [] }) } as unknown as import('../../../src/features/repository-context/application/indexing/semanticIndexPorts').SemanticIndexStore,
      embeddingAdapter: { embed: vi.fn().mockResolvedValue([[0.1]]) } as unknown as import('../../../src/features/repository-context/application/indexing/semanticIndexPorts').EmbeddingPort,
      textSearchProbe: { probe: vi.fn().mockResolvedValue({ state: 'ready' }) },
      checkStatus: vi.fn().mockResolvedValue(mockStatusResult),
    } as unknown as McpContextContainer & RepositoryContextContainer;

    const mcpStatus = await handleWorkspaceStatus(mockContainer);
    const cliStatus = await runStatusCommand({ workspace: 'D:/test-ws', quiet: true }, () => mockContainer);

    expect(cliStatus.schemaVersion).toBe(1);
    expect(cliStatus.workspaceBound).toBe(mcpStatus.workspaceBound);
    expect(cliStatus.repositoryIndex).toBe(mcpStatus.repositoryIndex);
    expect(cliStatus.knowledgeIndex).toBe(mcpStatus.knowledgeIndex);
    expect(cliStatus.semanticIndex).toBe(mcpStatus.semanticIndex);
    expect(cliStatus.textSearch).toBe(mcpStatus.textSearch);
  });
});

