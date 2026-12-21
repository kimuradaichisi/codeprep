// evaluation/orchestrator-poc/src/metrics.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { OrchestratorCandidateItem, EvaluationMetrics } from './types';

export interface GoldDefinition {
  readonly goldDirect: readonly string[];
  readonly goldImpact: readonly string[];
}

export function computeNdcgAtK(rankedPaths: readonly string[], goldSet: Set<string>, k: number): number {
  const topK = rankedPaths.slice(0, k);
  let dcg = 0;
  for (let i = 0; i < topK.length; i++) {
    const rel = goldSet.has(topK[i]) ? 1 : 0;
    dcg += rel / Math.log2(i + 2);
  }
  let idcg = 0;
  const idealCount = Math.min(k, goldSet.size);
  for (let i = 0; i < idealCount; i++) {
    idcg += 1 / Math.log2(i + 2);
  }
  return idcg === 0 ? 0 : Math.round((dcg / idcg) * 1000) / 1000;
}

export function auditEvidenceChain(
  candidate: OrchestratorCandidateItem,
  anchorFile: string
): { complete: boolean; phantomEdges: number } {
  if (candidate.classification !== 'indirect') {
    return { complete: true, phantomEdges: 0 };
  }
  const evidences = candidate.evidence;
  let phantomEdges = 0;
  let reachesTarget = false;

  for (const ev of evidences) {
    if (ev.path === candidate.path && ev.relatedPath === anchorFile && ev.kind === 'imports') {
      phantomEdges++;
    }
    if (ev.relatedPath === anchorFile) {
      reachesTarget = true;
    }
  }
  return { complete: reachesTarget, phantomEdges };
}

export interface MetricInput {
  readonly candidates: readonly OrchestratorCandidateItem[];
  readonly packedFilePaths?: readonly string[];
  readonly gold: GoldDefinition;
  readonly anchorFile: string;
  readonly contentBytes: number;
  readonly metadataEstimatedTokens: number;
  readonly contentEstimatedTokens: number;
  readonly totalEstimatedTokens: number;
  readonly snippetLinesTotal?: number;
  readonly elapsedMs: number;
  readonly toolCalls: number;
}

export function calculateMetrics(input: MetricInput): EvaluationMetrics {
  const poolPaths = new Set(input.candidates.map((c) => c.path));
  const goldDSet = new Set(input.gold.goldDirect);
  const goldISet = new Set(input.gold.goldImpact);

  const poolCovD = input.gold.goldDirect.filter((p) => poolPaths.has(p)).length / (input.gold.goldDirect.length || 1);
  const poolCovI = input.gold.goldImpact.filter((p) => poolPaths.has(p)).length / (input.gold.goldImpact.length || 1);

  const top5 = input.candidates.slice(0, 5).map((c) => c.path);
  const pAt5 = top5.filter((p) => goldISet.has(p)).length / Math.max(1, top5.length);

  const top10 = input.candidates.slice(0, 10).map((c) => c.path);
  const rAt10 = top10.filter((p) => goldISet.has(p)).length / (input.gold.goldImpact.length || 1);
  const ndcg = computeNdcgAtK(input.candidates.map((c) => c.path), goldISet, 10);
  const noise = top10.filter((p) => !goldISet.has(p)).length / Math.max(1, top10.length);

  let packedCovD: number | null = null;
  let packedCovI: number | null = null;
  if (input.packedFilePaths !== undefined) {
    const packedSet = new Set(input.packedFilePaths);
    packedCovD = Math.round((input.gold.goldDirect.filter((p) => packedSet.has(p)).length / (input.gold.goldDirect.length || 1)) * 1000) / 1000;
    packedCovI = Math.round((input.gold.goldImpact.filter((p) => packedSet.has(p)).length / (input.gold.goldImpact.length || 1)) * 1000) / 1000;
  }

  let chainOk = 0;
  let indirectCount = 0;
  let totalPhantom = 0;
  for (const c of input.candidates) {
    if (c.classification === 'indirect') {
      indirectCount++;
      const audit = auditEvidenceChain(c, input.anchorFile);
      if (audit.complete) chainOk++;
      totalPhantom += audit.phantomEdges;
    }
  }
  const chainCompleteness = indirectCount === 0 ? 1.0 : chainOk / indirectCount;

  return {
    candidatePoolCoverageDirect: Math.round(poolCovD * 1000) / 1000,
    candidatePoolCoverageImpact: Math.round(poolCovI * 1000) / 1000,
    candidatePrecisionAt5: Math.round(pAt5 * 1000) / 1000,
    candidateRecallAt10: Math.round(rAt10 * 1000) / 1000,
    candidateNdcgAt10: ndcg,
    packedFileCoverageDirect: packedCovD,
    packedFileCoverageImpact: packedCovI,
    noiseRate: Math.round(noise * 1000) / 1000,
    chainCompleteness: Math.round(chainCompleteness * 1000) / 1000,
    phantomEdgeCount: totalPhantom,
    candidateCount: input.candidates.length,
    contentFileCount: input.packedFilePaths ? input.packedFilePaths.length : 0,
    snippetLinesTotal: input.snippetLinesTotal ?? 0,
    contentBytes: input.contentBytes,
    metadataEstimatedTokens: input.metadataEstimatedTokens,
    contentEstimatedTokens: input.contentEstimatedTokens,
    totalEstimatedTokens: input.totalEstimatedTokens,
    elapsedMs: input.elapsedMs,
    toolCallCount: input.toolCalls,
  };
}
