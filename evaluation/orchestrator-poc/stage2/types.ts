// evaluation/orchestrator-poc/stage2/types.ts
/*
 * Copyright 2026 CodePrep Contributors
 */

export type ExperimentalArm = 'A_BARE_AI' | 'B_CODEPREP_C1';

export interface TaskAnchor {
  readonly filePath: string;
  readonly symbolName: string;
}

export interface TaskDefinition {
  readonly id: string;
  readonly title: string;
  readonly targetWorkspace: string;
  readonly targetCommit: string;
  readonly anchor: TaskAnchor;
  readonly userPrompt: string;
  readonly acceptanceTestCommand: string;
  readonly forbiddenGlobs: readonly string[];
}

export interface AgentUsageStats {
  readonly inputTokens: number | 'UNKNOWN';
  readonly outputTokens: number | 'UNKNOWN';
  readonly cachedInputTokens?: number | 'UNKNOWN';
  readonly totalTokens: number | 'UNKNOWN';
  readonly searchToolCalls: number;
  readonly readToolCalls: number;
  readonly filesReadUnique: number;
  readonly totalToolCalls: number;
}

export interface CodePrepBurden {
  readonly prepWallMs: number;
  readonly projectionBytes: number;
  readonly projectionEstimatedTokens: number;
}

export interface TrialResult {
  readonly taskId: string;
  readonly arm: ExperimentalArm;
  readonly runIndex: number;
  readonly repoHead: string;
  readonly modelName: string;
  readonly toolConfiguration: readonly string[];
  readonly seedOrTemperature: number;
  readonly pocSourceHash: string;
  readonly taskSuccess: boolean;
  readonly testsPassed: boolean;
  readonly unintendedChanges: boolean;
  readonly failureReason?: string;
  readonly firstCorrectFileTimeMs?: number;
  readonly firstCorrectSymbolTimeMs?: number;
  readonly usage: AgentUsageStats;
  readonly codePrepBurden?: CodePrepBurden;
  readonly wallMs: number;
  readonly agentWallMs: number;
  readonly apiCallCount: number;
  readonly retries: number;
  readonly promptTraceLocation: string;
  readonly finalDiffSha256: string;
}

export interface Stage2ComparisonSummary {
  readonly taskId: string;
  readonly successDiff: boolean; // B - A
  readonly tokenDeltaRatio: number; // (B_total - A_total) / A_total
  readonly searchToolDeltaRatio: number;
  readonly totalWallMsDeltaRatio: number;
}
