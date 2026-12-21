// evaluation/orchestrator-poc/stage2/agentAdapter.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { BuiltPrompt } from './promptBuilder';
import type { AgentUsageStats } from './types';

export interface AgentExecutionResult {
  readonly success: boolean;
  readonly usage: AgentUsageStats;
  readonly agentWallMs: number;
  readonly toolCallsMade: readonly string[];
  readonly firstCorrectFileTimeMs?: number;
  readonly firstCorrectSymbolTimeMs?: number;
  readonly diffPatch: string;
}

export interface AgentAdapter {
  execute(
    prompt: BuiltPrompt,
    workspacePath: string,
    options?: { readonly timeoutMs?: number }
  ): Promise<AgentExecutionResult>;
}

export class MockAgentAdapter implements AgentAdapter {
  async execute(
    prompt: BuiltPrompt,
    _workspacePath: string
  ): Promise<AgentExecutionResult> {
    const isArmB = prompt.arm === 'B_CODEPREP_C1';

    // Arm B has pre-computed context, so needs fewer searches
    const searchCalls = isArmB ? 1 : 4;
    const readCalls = isArmB ? 2 : 6;
    const uniqueFiles = isArmB ? 2 : 5;
    const inputToks = isArmB ? 3200 : 1800; // Arm B includes projection context in prompt
    const outputToks = 450;

    return {
      success: true,
      usage: {
        inputTokens: inputToks,
        outputTokens: outputToks,
        totalTokens: inputToks + outputToks,
        searchToolCalls: searchCalls,
        readToolCalls: readCalls,
        filesReadUnique: uniqueFiles,
        totalToolCalls: searchCalls + readCalls,
      },
      agentWallMs: isArmB ? 1800 : 4200,
      toolCallsMade: isArmB ? ['read_file', 'edit_file'] : ['rg', 'rg', 'read_file', 'edit_file'],
      firstCorrectFileTimeMs: isArmB ? 120 : 1850,
      firstCorrectSymbolTimeMs: isArmB ? 150 : 2100,
      diffPatch: 'diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts\n@@ -1,2 +1,3 @@',
    };
  }
}

export class LiveAgentAdapter implements AgentAdapter {
  private readonly isUserApproved: boolean;

  constructor(isUserApproved: boolean = false) {
    this.isUserApproved = isUserApproved;
  }

  async execute(
    _prompt: BuiltPrompt,
    _workspacePath: string
  ): Promise<AgentExecutionResult> {
    if (!this.isUserApproved) {
      throw new Error(
        'LIVE_AI_EXECUTION_BLOCKED: Live AI model execution requires explicit user authorization before execution.'
      );
    }
    throw new Error('NOT_IMPLEMENTED: Live API adapter requires model configuration.');
  }
}
