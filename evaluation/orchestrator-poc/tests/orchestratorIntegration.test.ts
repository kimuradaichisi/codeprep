// evaluation/orchestrator-poc/tests/orchestratorIntegration.test.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { ThinContextOrchestrator } from '../src/orchestrator';
import type { EvaluationScenario } from '../src/types';

describe('ThinContextOrchestrator Integration', () => {
  it('executes orchestrator against codeprep workspace deterministically', async () => {
    const container = createRepositoryContextContainer('D:/git/codeprep');
    const orchestrator = new ThinContextOrchestrator(container);

    const scenario: EvaluationScenario = {
      id: 'codeprep-test',
      workspace: 'D:/git/codeprep',
      task: 'evaluateContextConfidence signature change',
      anchor: {
        targetType: 'symbol',
        target: 'evaluateContextConfidence',
        file: 'src/features/repository-context/domain/discovery/ContextConfidenceEvaluator.ts',
      },
      intent: 'impact',
      limits: {
        maxCandidates: 10,
        maxFiles: 3,
        maxTokens: 5000,
      },
    };

    const res1 = await orchestrator.execute(scenario, 'test-commit');
    const res2 = await orchestrator.execute(scenario, 'test-commit');

    expect(res1.candidateCount).toBeGreaterThan(0);
    expect(res1.selectedFileCount).toBeLessThanOrEqual(3);
    expect(res1.candidates.length).toBe(res2.candidates.length);
    expect(res1.candidates[0].path).toBe(res2.candidates[0].path);
    expect(res1.totalEstimatedTokens).toBeLessThanOrEqual(5000);
  });

  it('handles changesets workspace if directory exists', async () => {
    if (!fs.existsSync('D:/git/changesets')) {
      return;
    }
    const container = createRepositoryContextContainer('D:/git/changesets');
    const orchestrator = new ThinContextOrchestrator(container);

    const scenario: EvaluationScenario = {
      id: 'changesets-test',
      workspace: 'D:/git/changesets',
      task: 'readConfig contract impact',
      anchor: {
        targetType: 'symbol',
        target: 'readConfig',
        file: 'packages/config/src/parse.ts',
      },
      intent: 'impact',
      limits: {
        maxCandidates: 20,
        maxFiles: 5,
        maxTokens: 6000,
      },
    };

    const res = await orchestrator.execute(scenario, 'test-commit');
    expect(res.candidateCount).toBeGreaterThan(0);
    const addCmd = res.candidates.find((c) => c.path.includes('commands/add/index.ts'));
    expect(addCmd).toBeDefined();
    expect(addCmd?.classification).toBe('indirect');
    expect(res.selectedFileCount).toBeLessThanOrEqual(5);
  });
});
