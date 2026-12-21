/*
 * Copyright 2026 CodePrep Contributors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {
  CandidateSnapshot,
  GoldEvaluationSet,
  RankingOutput,
  RankResult,
} from './types';

export interface QualityMetrics {
  readonly candidatePoolCoverage?: number;
  readonly precisionAt1?: number;
  readonly precisionAt3?: number;
  readonly precisionAt5?: number;
  readonly recallAt1?: number;
  readonly recallAt3?: number;
  readonly recallAt5?: number;
  readonly recallAt10?: number;
  readonly mrr?: number;
  readonly ndcgAt5?: number;
  readonly ndcgAt10?: number;
  readonly noiseAt5?: number;
  readonly jsonValidRate: number;
  readonly evidenceIdValidRate: number;
  readonly unknownCandidateRate: number;
}

export interface ComprehensiveEvaluation {
  readonly provider: string;
  readonly model: string;
  readonly status: string;
  readonly wallClockMs: number;
  readonly modelInvocationMs?: number;
  readonly promptTokens?: number;
  readonly completionTokens?: number;
  readonly totalTokens?: number;
  readonly estimatedUsdCost?: number;
  readonly retryCount: number;
  readonly quality: QualityMetrics;
}

function computePrecisionAtK(rankedPaths: readonly string[], goldSet: Set<string>, k: number): number {
  if (k <= 0) return 0;
  const topK = rankedPaths.slice(0, k);
  if (topK.length === 0) return 0;
  const hits = topK.filter((p) => goldSet.has(p)).length;
  return hits / topK.length;
}

function computeRecallAtK(rankedPaths: readonly string[], goldSet: Set<string>, k: number): number {
  if (goldSet.size === 0) return 0;
  const topK = rankedPaths.slice(0, k);
  const hits = topK.filter((p) => goldSet.has(p)).length;
  return hits / goldSet.size;
}

function computeMrr(rankedPaths: readonly string[], goldSet: Set<string>): number {
  for (let i = 0; i < rankedPaths.length; i += 1) {
    if (goldSet.has(rankedPaths[i])) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

function computeDcg(rankedPaths: readonly string[], goldSet: Set<string>, k: number): number {
  let dcg = 0;
  const limit = Math.min(rankedPaths.length, k);
  for (let i = 0; i < limit; i += 1) {
    const rel = goldSet.has(rankedPaths[i]) ? 1 : 0;
    if (rel > 0) {
      dcg += rel / Math.log2(i + 2);
    }
  }
  return dcg;
}

function computeNdcgAtK(rankedPaths: readonly string[], goldSet: Set<string>, k: number): number {
  if (goldSet.size === 0) return 0;
  const dcg = computeDcg(rankedPaths, goldSet, k);
  // Ideal DCG
  let idcg = 0;
  const idealCount = Math.min(goldSet.size, k);
  for (let i = 0; i < idealCount; i += 1) {
    idcg += 1 / Math.log2(i + 2);
  }
  return idcg > 0 ? dcg / idcg : 0;
}

function evaluateEvidenceAndUnknown(
  output: RankingOutput | undefined,
  snapshot: CandidateSnapshot,
): { evRate: number; unknownRate: number } {
  if (!output || output.ranked.length === 0) {
    return { evRate: 0, unknownRate: 0 };
  }
  const candMap = new Map(snapshot.candidates.map((c) => [c.id, new Set(c.evidenceIds)]));
  let totalEv = 0;
  let validEv = 0;
  let unknownCount = 0;

  for (const item of output.ranked) {
    const validSet = candMap.get(item.candidateId);
    if (!validSet) {
      unknownCount += 1;
      continue;
    }
    for (const eid of item.evidenceIds) {
      totalEv += 1;
      if (validSet.has(eid)) {
        validEv += 1;
      }
    }
  }

  const evRate = totalEv > 0 ? validEv / totalEv : 1.0;
  const unknownRate = output.ranked.length > 0 ? unknownCount / output.ranked.length : 0.0;
  return { evRate, unknownRate };
}

export function evaluateRanking(
  result: RankResult,
  snapshot: CandidateSnapshot,
  gold?: GoldEvaluationSet,
): ComprehensiveEvaluation {
  const isJsonValid = result.status === 'SUCCESS' && result.output !== undefined;
  const { evRate, unknownRate } = evaluateEvidenceAndUnknown(result.output, snapshot);

  let quality: QualityMetrics;

  if (gold && gold.relevantPaths.length > 0) {
    const goldSet = new Set(gold.relevantPaths);
    const poolPaths = new Set(snapshot.candidates.map((c) => c.path));
    const coverageHits = gold.relevantPaths.filter((p) => poolPaths.has(p)).length;
    const poolCoverage = coverageHits / gold.relevantPaths.length;

    const candPathMap = new Map(snapshot.candidates.map((c) => [c.id, c.path]));
    const rankedPaths = (result.output?.ranked ?? []).map((r) => candPathMap.get(r.candidateId) ?? '');

    const p5 = computePrecisionAtK(rankedPaths, goldSet, 5);

    quality = {
      candidatePoolCoverage: poolCoverage,
      precisionAt1: computePrecisionAtK(rankedPaths, goldSet, 1),
      precisionAt3: computePrecisionAtK(rankedPaths, goldSet, 3),
      precisionAt5: p5,
      recallAt1: computeRecallAtK(rankedPaths, goldSet, 1),
      recallAt3: computeRecallAtK(rankedPaths, goldSet, 3),
      recallAt5: computeRecallAtK(rankedPaths, goldSet, 5),
      recallAt10: computeRecallAtK(rankedPaths, goldSet, 10),
      mrr: computeMrr(rankedPaths, goldSet),
      ndcgAt5: computeNdcgAtK(rankedPaths, goldSet, 5),
      ndcgAt10: computeNdcgAtK(rankedPaths, goldSet, 10),
      noiseAt5: 1 - p5,
      jsonValidRate: isJsonValid ? 1.0 : 0.0,
      evidenceIdValidRate: evRate,
      unknownCandidateRate: unknownRate,
    };
  } else {
    quality = {
      jsonValidRate: isJsonValid ? 1.0 : 0.0,
      evidenceIdValidRate: evRate,
      unknownCandidateRate: unknownRate,
    };
  }

  return {
    provider: result.provider,
    model: result.model,
    status: result.status,
    wallClockMs: result.wallClockMs,
    modelInvocationMs: result.modelInvocationMs,
    promptTokens: result.usage?.promptTokens,
    completionTokens: result.usage?.completionTokens,
    totalTokens: result.usage?.totalTokens,
    estimatedUsdCost: result.usage?.estimatedUsdCost,
    retryCount: result.retryCount,
    quality,
  };
}
