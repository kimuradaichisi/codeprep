// evaluation/orchestrator-poc/stage2/tests/harness.test.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FROZEN_TASKS } from '../taskRegistry';
import { buildExperimentPrompt } from '../promptBuilder';
import { MockAgentAdapter, LiveAgentAdapter } from '../agentAdapter';
import { runTrial, computeComparisonSummary } from '../runner';
import { computePocHash } from '../runDryRun';

const FIXTURE_FILES: Readonly<Record<string, string>> = {
  'packages/config/src/parse.ts':
    'export function readConfig(raw: string): unknown {\n  return JSON.parse(raw);\n}\n',
  'packages/cli/src/index.ts':
    "import { readConfig } from '../../config/src/parse';\n\nexport const config = readConfig('{}');\n",
};

function createFixtureWorkspace(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'codeprep-stage2-'));
  for (const [relativePath, content] of Object.entries(FIXTURE_FILES)) {
    const filePath = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
  return root;
}

describe('Stage 2 Harness Unit Tests', () => {
  const task = FROZEN_TASKS[0];

  it('ensures prompt fairness and identical anchors for both arms', () => {
    const promptA = buildExperimentPrompt(task, 'A_BARE_AI');
    const promptB = buildExperimentPrompt(task, 'B_CODEPREP_C1', '{"mock": true}');

    // Both prompts must contain the exact same anchor section
    expect(promptA.userMessage).toContain(`Target File: \`${task.anchor.filePath}\``);
    expect(promptA.userMessage).toContain(`Target Symbol: \`${task.anchor.symbolName}\``);
    expect(promptB.userMessage).toContain(`Target File: \`${task.anchor.filePath}\``);
    expect(promptB.userMessage).toContain(`Target Symbol: \`${task.anchor.symbolName}\``);

    // Only Arm B has CodePrep context
    expect(promptA.userMessage).not.toContain('CodePrep Analysis Context');
    expect(promptB.userMessage).toContain('CodePrep Analysis Context');
    expect(promptB.userMessage).toContain('{"mock": true}');
  });

  it('throws if Arm B is called without C1 projection JSON', () => {
    expect(() => buildExperimentPrompt(task, 'B_CODEPREP_C1')).toThrow(
      'Arm B requires C1 projection JSON'
    );
  });

  it('blocks LiveAgentAdapter without explicit user authorization', async () => {
    const adapter = new LiveAgentAdapter(false);
    const prompt = buildExperimentPrompt(task, 'A_BARE_AI');
    await expect(adapter.execute(prompt, task.targetWorkspace)).rejects.toThrow(
      'LIVE_AI_EXECUTION_BLOCKED'
    );
  });

  it('computes comparison summary accurately', () => {
    const pocHash = computePocHash();
    const resA = {
      taskId: 'task-1',
      arm: 'A_BARE_AI' as const,
      runIndex: 1,
      repoHead: 'head-1',
      modelName: 'test',
      toolConfiguration: [],
      seedOrTemperature: 0,
      pocSourceHash: pocHash,
      taskSuccess: true,
      testsPassed: true,
      unintendedChanges: false,
      usage: {
        inputTokens: 1000,
        outputTokens: 500,
        totalTokens: 1500,
        searchToolCalls: 10,
        readToolCalls: 5,
        filesReadUnique: 5,
        totalToolCalls: 15,
      },
      wallMs: 1000,
      agentWallMs: 800,
      apiCallCount: 1,
      retries: 0,
      promptTraceLocation: '',
      finalDiffSha256: 'abc',
    };

    const resB = {
      ...resA,
      arm: 'B_CODEPREP_C1' as const,
      usage: {
        ...resA.usage,
        totalTokens: 1200, // 20% reduction
        searchToolCalls: 2, // 80% reduction
      },
      wallMs: 500, // 50% reduction
    };

    const summary = computeComparisonSummary(resA, resB);
    expect(summary.tokenDeltaRatio).toBeCloseTo(-0.2);
    expect(summary.searchToolDeltaRatio).toBeCloseTo(-0.8);
    expect(summary.totalWallMsDeltaRatio).toBeCloseTo(-0.5);
  });

  it('executes mock trials with runner and captures burdens', async () => {
    const mockAgent = new MockAgentAdapter();
    const pocHash = computePocHash();
    const workspace = createFixtureWorkspace();
    const fixtureTask = { ...task, targetWorkspace: workspace };
    const options = { runIndex: 1, modelName: 'mock-model', pocSourceHash: pocHash };

    try {
      const resA = await runTrial(fixtureTask, 'A_BARE_AI', mockAgent, workspace, options);
      expect(resA.taskSuccess).toBe(true);
      expect(resA.codePrepBurden).toBeUndefined();

      const resB = await runTrial(fixtureTask, 'B_CODEPREP_C1', mockAgent, workspace, options);
      expect(resB.taskSuccess).toBe(true);
      expect(resB.codePrepBurden).toBeDefined();
      expect(resB.codePrepBurden?.projectionBytes).toBeGreaterThan(0);
    } finally {
      await fs.promises.rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
