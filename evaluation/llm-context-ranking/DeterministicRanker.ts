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

import type { CandidateRanker } from './CandidateRanker';
import { PROMPT_VERSION } from './PromptBuilder';
import type {
  CandidatePriority,
  CandidateSnapshot,
  RankConfig,
  RankedCandidate,
  RankResult,
} from './types';

function assignPriority(score: number | undefined, index: number): CandidatePriority {
  if (score !== undefined) {
    if (score >= 70) return 'HIGH';
    if (score >= 40) return 'MEDIUM';
    return 'LOW';
  }
  if (index < 3) return 'HIGH';
  if (index < 8) return 'MEDIUM';
  return 'LOW';
}

export class DeterministicRanker implements CandidateRanker {
  public async rank(input: CandidateSnapshot, _config: RankConfig): Promise<RankResult> {
    const start = Date.now();

    const ranked: RankedCandidate[] = input.candidates.map((cand, idx) => {
      const priority = assignPriority(cand.structuralScore, idx);
      return {
        candidateId: cand.id,
        priority,
        reason: `Deterministic baseline (score: ${cand.structuralScore ?? 'none'}, sources: ${cand.sources.join(',')})`,
        evidenceIds: cand.evidenceIds,
        needsInspection: priority !== 'LOW',
      };
    });

    const elapsed = Date.now() - start;

    return {
      provider: 'deterministic',
      model: 'deterministic-baseline',
      status: 'SUCCESS',
      promptVersion: PROMPT_VERSION,
      output: {
        schemaVersion: 1,
        ranked,
        unresolvedQuestions: [],
      },
      wallClockMs: elapsed,
      modelInvocationMs: 0,
      retryCount: 0,
    };
  }
}
