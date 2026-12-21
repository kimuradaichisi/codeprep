// evaluation/orchestrator-poc/tests/orchestrator.test.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import {
  estimateTokens,
  classifyCandidate,
  validateSafePath,
  ThinContextOrchestrator,
} from '../src/orchestrator';
import {
  computeNdcgAtK,
  auditEvidenceChain,
} from '../src/metrics';
import type { OrchestratorCandidateItem, EvaluationScenario } from '../src/types';

describe('ThinContextOrchestrator Utilities', () => {
  it('estimates tokens based on 4 characters per token', () => {
    expect(estimateTokens(0)).toBe(0);
    expect(estimateTokens(4)).toBe(1);
    expect(estimateTokens(5)).toBe(2);
    expect(estimateTokens(100)).toBe(25);
  });

  it('classifies candidates into direct, indirect, mention, unresolved', () => {
    expect(classifyCandidate(['indirect:wrapped-import'])).toBe('indirect');
    expect(classifyCandidate(['incoming:imports'])).toBe('direct');
    expect(classifyCandidate(['incoming:reexports'])).toBe('direct');
    expect(classifyCandidate(['related:test'])).toBe('direct');
    expect(classifyCandidate(['incoming:mentions'])).toBe('mention');
    expect(classifyCandidate(['unknown:reason'])).toBe('unresolved');
  });

  it('validates safe paths and rejects path traversal or absolute paths', () => {
    expect(validateSafePath('packages/config/src/parse.ts')).toBe(true);
    expect(validateSafePath('src/features/token/domain/TokenCount.ts')).toBe(true);
    expect(validateSafePath('../secret/passwords.txt')).toBe(false);
    expect(validateSafePath('packages/../../etc/passwd')).toBe(false);
    expect(validateSafePath('/root/etc/passwd')).toBe(false);
    expect(validateSafePath('\\Windows\\System32')).toBe(false);
  });

  it('computes ndcg@k correctly', () => {
    const gold = new Set(['a', 'b', 'c']);
    expect(computeNdcgAtK(['a', 'b', 'c', 'd'], gold, 3)).toBe(1);
    expect(computeNdcgAtK(['x', 'y', 'z'], gold, 3)).toBe(0);
  });

  it('audits evidence chain and detects phantom direct edges', () => {
    const validCandidate: OrchestratorCandidateItem = {
      path: 'packages/cli/src/commands/add/index.ts',
      rank: 6,
      score: 78,
      reasons: ['indirect:wrapped-import'],
      source: 'deterministic',
      classification: 'indirect',
      selectedForContent: true,
      evidence: [
        {
          kind: 'imports',
          path: 'packages/cli/src/commands/add/index.ts',
          relatedPath: 'packages/cli/src/utils/read-config.ts',
        },
        {
          kind: 'wrapper',
          path: 'packages/cli/src/utils/read-config.ts',
          relatedPath: 'packages/config/src/index.ts',
        },
        {
          kind: 'reexports',
          path: 'packages/config/src/index.ts',
          relatedPath: 'packages/config/src/parse.ts',
        },
      ],
    };

    const audit1 = auditEvidenceChain(validCandidate, 'packages/config/src/parse.ts');
    expect(audit1.complete).toBe(true);
    expect(audit1.phantomEdges).toBe(0);

    const phantomCandidate: OrchestratorCandidateItem = {
      ...validCandidate,
      evidence: [
        {
          kind: 'imports',
          path: 'packages/cli/src/commands/add/index.ts',
          relatedPath: 'packages/config/src/parse.ts', // Phantom direct edge!
        },
      ],
    };
    const audit2 = auditEvidenceChain(phantomCandidate, 'packages/config/src/parse.ts');
    expect(audit2.phantomEdges).toBe(1);
  });

  it('strictly enforces total token budget under extreme limit', async () => {
    const mockContainer = {
      project: { id: 'test', name: 'Test', rootPath: '/mock', excludePatterns: [] },
      impactUseCase: {
        execute: async () => ({
          schemaVersion: 1,
          ok: true,
          repository: { id: 'test', root: '/mock' },
          target: { targetType: 'symbol' as const, name: 'foo', path: 'foo.ts', artifactRole: 'IMPLEMENTATION' as const },
          count: 2,
          impactCandidates: [
            { path: 'a.ts', score: 90, reasons: ['incoming:imports'], evidence: [] },
            { path: 'b.ts', score: 80, reasons: ['incoming:imports'], evidence: [] },
          ],
        }),
      },
      fileContentPort: {
        canRead: async () => true,
        read: async (_p: any, path: string) => `Content of ${path}: `.repeat(500), // ~7,500 chars
      },
    };

    const orchestrator = new ThinContextOrchestrator(mockContainer as any);

    // Limit is strictly 600 tokens
    const scenario: EvaluationScenario = {
      id: 'tight-budget',
      workspace: '/mock',
      task: 'tight budget task',
      anchor: { targetType: 'symbol', target: 'foo', file: 'foo.ts' },
      intent: 'impact',
      limits: { maxCandidates: 10, maxFiles: 2, maxTokens: 600 },
    };

    const res = await orchestrator.execute(scenario, 'test-commit');
    expect(res.totalEstimatedTokens).toBeLessThanOrEqual(600);
    expect(res.contents.length).toBeGreaterThan(0);
    expect(res.contents[0].truncated).toBe(true);
  });
});
