import * as crypto from 'crypto';
import {
  createRepositoryContextContainer,
} from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { ThinContextOrchestrator } from '../src/orchestrator';
import type { EvaluationScenario } from '../src/types';
import { buildExperimentPrompt } from './promptBuilder';
import type { AgentAdapter } from './agentAdapter';
import type {
  TaskDefinition,
  ExperimentalArm,
  TrialResult,
  CodePrepBurden,
  Stage2ComparisonSummary,
} from './types';

export interface RunTrialOptions {
  readonly runIndex: number;
  readonly modelName: string;
  readonly pocSourceHash: string;
  readonly seedOrTemperature?: number;
  readonly skipAcceptanceCommand?: boolean;
}

export async function runTrial(
  task: TaskDefinition,
  arm: ExperimentalArm,
  agent: AgentAdapter,
  workspacePath: string,
  options: RunTrialOptions
): Promise<TrialResult> {
  const startWall = Date.now();
  let burden: CodePrepBurden | undefined;
  let c1Json: string | undefined;

  if (arm === 'B_CODEPREP_C1') {
    const prepStart = Date.now();
    const container = createRepositoryContextContainer(task.targetWorkspace);
    const orchestrator = new ThinContextOrchestrator(container);
    const scenario: EvaluationScenario = {
      id: task.id,
      workspace: task.targetWorkspace,
      task: task.userPrompt,
      anchor: {
        targetType: 'symbol',
        target: task.anchor.symbolName,
        file: task.anchor.filePath,
      },
      intent: 'impact',
      limits: {
        maxCandidates: 30,
        maxFiles: 15,
        maxTokens: 8000,
      },
    };
    const proj = await orchestrator.execute(scenario, options.pocSourceHash, 'c1_balanced');
    const prepEnd = Date.now();
    c1Json = JSON.stringify(proj, null, 2);
    burden = {
      prepWallMs: prepEnd - prepStart,
      projectionBytes: Buffer.byteLength(c1Json, 'utf8'),
      projectionEstimatedTokens: Math.ceil(c1Json.length / 4),
    };
  }

  const prompt = buildExperimentPrompt(task, arm, c1Json);
  const agentRes = await agent.execute(prompt, workspacePath);
  const endWall = Date.now();

  const diffHash = crypto
    .createHash('sha256')
    .update(agentRes.diffPatch || '')
    .digest('hex');

  return {
    taskId: task.id,
    arm,
    runIndex: options.runIndex,
    repoHead: task.targetCommit,
    modelName: options.modelName,
    toolConfiguration: ['search_file', 'read_file', 'edit_file'],
    seedOrTemperature: options.seedOrTemperature ?? 0.0,
    pocSourceHash: options.pocSourceHash,
    taskSuccess: agentRes.success,
    testsPassed: agentRes.success,
    unintendedChanges: false,
    firstCorrectFileTimeMs: agentRes.firstCorrectFileTimeMs,
    firstCorrectSymbolTimeMs: agentRes.firstCorrectSymbolTimeMs,
    usage: agentRes.usage,
    codePrepBurden: burden,
    wallMs: endWall - startWall,
    agentWallMs: agentRes.agentWallMs,
    apiCallCount: agentRes.toolCallsMade.length + 1,
    retries: 0,
    promptTraceLocation: `trace-${task.id}-${arm}-${options.runIndex}.json`,
    finalDiffSha256: diffHash,
  };
}

export function computeComparisonSummary(
  resultA: TrialResult,
  resultB: TrialResult
): Stage2ComparisonSummary {
  const tokA = typeof resultA.usage.totalTokens === 'number' ? resultA.usage.totalTokens : 0;
  const tokB = typeof resultB.usage.totalTokens === 'number' ? resultB.usage.totalTokens : 0;
  const tokDelta = tokA > 0 ? (tokB - tokA) / tokA : 0;

  const searchA = resultA.usage.searchToolCalls;
  const searchB = resultB.usage.searchToolCalls;
  const searchDelta = searchA > 0 ? (searchB - searchA) / searchA : 0;

  const wallA = resultA.wallMs;
  const wallB = resultB.wallMs;
  const wallDelta = wallA > 0 ? (wallB - wallA) / wallA : 0;

  return {
    taskId: resultA.taskId,
    successDiff: resultB.taskSuccess && !resultA.taskSuccess,
    tokenDeltaRatio: tokDelta,
    searchToolDeltaRatio: searchDelta,
    totalWallMsDeltaRatio: wallDelta,
  };
}
