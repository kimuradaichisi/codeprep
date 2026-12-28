// apps/mcp/tools/__tests__/prepareContextTool.test.ts
import { describe, expect, it, vi } from 'vitest';
import type { McpContextContainer } from '../../composition';
import type { McpPrepareContextResult } from '../../types';
import { handlePrepareContext, prepareContextToolDefinition, PREPARE_CONTEXT_TOOL_NAME } from '../prepareContextTool';

describe(PREPARE_CONTEXT_TOOL_NAME, () => {
  const createMockContainer = (prepareResult: unknown): McpContextContainer => ({
    project: { id: 'test-proj', name: 'Test', rootPath: 'D:/test-workspace' },
    discoverUseCase: {} as any,
    enrichUseCase: {} as any,
    buildContextUseCase: {} as any,
    prepareContextUseCase: {
      execute: vi.fn().mockResolvedValue({ warnings: [], ...(prepareResult as object) }),
    } as any,
    formatter: {} as any,
    fileContentPort: { canRead: vi.fn(), read: vi.fn() },
    checkStatus: vi.fn(),
  });

  it('returns AUTO_FAST_PACK with contextPack when confidence is HIGH', async () => {
    const mockOutput = {
      task: 'fix refund bug',
      candidates: [{
        candidate: { projectId: 'test-proj', relativePath: 'src/refund.ts', score: 90, reasons: ['exactMatch'], matchedTerms: ['refund'] },
        evidence: [],
        supportScore: 50,
      }],
      confidence: { level: 'HIGH', score: 0.9, reasons: ['dominant_candidate'] },
      decision: { decision: 'AUTO_FAST_PACK', requiresSelection: false, strategy: 'fast', autoSelectedEntryPoints: ['src/refund.ts'] },
      contextPack: {
        manifest: { projectId: 'test-proj', task: 'fix refund bug', entryPoints: ['src/refund.ts'], entries: [], budget: { bytes: 100, estimatedTokens: 25, limit: 40000, withinLimit: true } },
        content: '# Complete Pack Content',
        warnings: [],
      },
    };

    const container = createMockContainer(mockOutput);
    const res = (await handlePrepareContext(container, { task: 'fix refund bug' })) as McpPrepareContextResult;

    expect(res.task).toBe('fix refund bug');
    expect(res.confidence.level).toBe('HIGH');
    expect(res.decision).toBe('AUTO_FAST_PACK');
    expect(res.requiresSelection).toBe(false);
    expect(res.contextPack).toBeDefined();
    expect(res.contextPack?.content).toBe('# Complete Pack Content');
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0].relativePath).toBe('src/refund.ts');
  });

  it('returns MANUAL_SELECTION_REQUIRED without contextPack when confidence is MEDIUM', async () => {
    const mockOutput = {
      task: 'update payment flow',
      candidates: [{
        candidate: { projectId: 'test-proj', relativePath: 'src/payment.ts', score: 70, reasons: ['termMatch'], matchedTerms: ['payment'] },
        evidence: [],
        supportScore: 10,
      }],
      confidence: { level: 'MEDIUM', score: 0.6, reasons: ['multiple_candidates'] },
      decision: { decision: 'MANUAL_SELECTION_REQUIRED', requiresSelection: true, strategy: 'standard', autoSelectedEntryPoints: [] },
      contextPack: undefined,
    };

    const container = createMockContainer(mockOutput);
    const res = (await handlePrepareContext(container, { task: 'update payment flow' })) as McpPrepareContextResult;

    expect(res.confidence.level).toBe('MEDIUM');
    expect(res.decision).toBe('MANUAL_SELECTION_REQUIRED');
    expect(res.requiresSelection).toBe(true);
    expect(res.contextPack).toBeUndefined();
    expect(res.strategy).toBe('standard');
  });

  it('rejects empty or invalid task input', async () => {
    const container = createMockContainer({});
    await expect(handlePrepareContext(container, { task: '' })).rejects.toThrow('Field "task" must be a non-empty string');
    await expect(handlePrepareContext(container, null)).rejects.toThrow('Input must be an object');
  });

  const emptyResult = {
    task: 't',
    candidates: [],
    confidence: { level: 'low', score: 10, reasons: [] },
    decision: { decision: 'MANUAL_SELECTION_REQUIRED', requiresSelection: true, strategy: 'expanded', autoSelectedEntryPoints: [] },
  };

  it('passes goal and budget to the use case, with maxCandidates taking precedence over budget.maxFiles', async () => {
    const container = createMockContainer(emptyResult);
    await handlePrepareContext(container, { goal: 't', budget: { maxFiles: 5, maxTokens: 8000 } });
    await handlePrepareContext(container, { task: 't', maxCandidates: 3, budget: { maxFiles: 5 } });

    const execute = vi.mocked(container.prepareContextUseCase.execute);
    expect(execute.mock.calls[0]![0]).toMatchObject({ task: 't', maxCandidates: 5, tokenLimit: 8000 });
    expect(execute.mock.calls[1]![0]).toMatchObject({ maxCandidates: 3, tokenLimit: 40000 });
  });

  it('rejects retired inputs and non-file anchors', async () => {
    const container = createMockContainer(emptyResult);
    for (const input of [{ intent: 'review' }, { scope: { kind: 'repository' } }, { strategy: 'fast' }]) {
      await expect(handlePrepareContext(container, { task: 't', ...input })).rejects.toThrow('was retired');
    }
    for (const anchor of [{ kind: 'symbol', name: 'x' }, { kind: 'text', text: 'x' }, { kind: 'directory', path: 'src' }, { kind: 'file' }]) {
      await expect(handlePrepareContext(container, { task: 't', anchors: [anchor] })).rejects.toThrow('Only file anchors');
    }
    expect(container.prepareContextUseCase.execute).not.toHaveBeenCalled();
  });

  it('does not offer retired inputs in the tool schema', () => {
    const properties = Object.keys(prepareContextToolDefinition.inputSchema.properties);
    expect(properties).not.toContain('intent');
    expect(properties).not.toContain('scope');
    expect(properties).not.toContain('strategy');
  });
});

