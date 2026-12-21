// evaluation/orchestrator-poc/src/types.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CanonicalEvidenceDto } from '../../../src/features/repository-context/application/contract/CanonicalResultModel';

export type OrchestratorClassification = 'direct' | 'indirect' | 'mention' | 'unresolved';
export type OrchestratorMode = 'c0_greedy' | 'c1_balanced';

export interface EvaluationScenarioAnchor {
  readonly targetType: 'file' | 'symbol';
  readonly target: string;
  readonly file: string;
}

export interface EvaluationScenarioLimits {
  readonly maxCandidates: number;
  readonly maxFiles: number;
  readonly maxTokens: number;
  readonly perFileMaxTokens?: number;
}

export interface EvaluationScenario {
  readonly id: string;
  readonly workspace: string;
  readonly task: string;
  readonly anchor?: EvaluationScenarioAnchor;
  readonly intent: 'impact' | 'explore';
  readonly limits: EvaluationScenarioLimits;
}

export interface OrchestratorCandidateItem {
  readonly path: string;
  readonly rank: number;
  readonly score: number;
  readonly role?: string;
  readonly reasons: readonly string[];
  readonly source: string;
  readonly evidence: readonly CanonicalEvidenceDto[];
  readonly classification: OrchestratorClassification;
  readonly selectedForContent: boolean;
  readonly selectionReason?: string;
}

export interface LoadedFileContent {
  readonly path: string;
  readonly length: number;
  readonly estimatedTokens: number;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly snippetLines?: number;
  readonly isExcerpt?: boolean;
  readonly selectionCategory?: 'target' | 'direct_consumer' | 'indirect_consumer' | 'test' | 'other';
  readonly truncated: boolean;
  readonly content: string;
}

export interface OrchestratorProjection {
  readonly scenarioId: string;
  readonly repositoryCommit: string;
  readonly task: string;
  readonly anchor?: EvaluationScenarioAnchor;
  readonly intent: string;
  readonly mode?: OrchestratorMode;
  readonly candidates: readonly OrchestratorCandidateItem[];
  readonly contents: readonly LoadedFileContent[];
  readonly warnings: readonly string[];
  readonly limits: EvaluationScenarioLimits;
  readonly elapsedMs: number;
  readonly candidateCount: number;
  readonly selectedFileCount: number;
  readonly metadataEstimatedTokens: number;
  readonly contentEstimatedTokens: number;
  readonly totalEstimatedTokens: number;
}

export interface EvaluationMetrics {
  readonly candidatePoolCoverageDirect: number;
  readonly candidatePoolCoverageImpact: number;
  readonly candidatePrecisionAt5: number;
  readonly candidateRecallAt10: number;
  readonly candidateNdcgAt10: number;
  readonly packedFileCoverageDirect: number | null;
  readonly packedFileCoverageImpact: number | null;
  readonly noiseRate: number;
  readonly chainCompleteness: number;
  readonly phantomEdgeCount: number;
  readonly candidateCount: number;
  readonly contentFileCount: number;
  readonly snippetLinesTotal: number;
  readonly contentBytes: number;
  readonly metadataEstimatedTokens: number;
  readonly contentEstimatedTokens: number;
  readonly totalEstimatedTokens: number;
  readonly elapsedMs: number;
  readonly toolCallCount: number;
}
