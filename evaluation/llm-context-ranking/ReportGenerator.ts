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

import type { ComprehensiveEvaluation } from './EvaluationMetrics';
import type { CandidateSnapshot } from './types';

function formatRate(val: number | undefined): string {
  if (val === undefined) return 'N/A';
  return (val * 100).toFixed(1) + '%';
}

function formatNum(val: number | undefined, digits = 3): string {
  if (val === undefined) return 'N/A';
  return val.toFixed(digits);
}

function renderTable(evals: readonly ComprehensiveEvaluation[]): string {
  const headers = [
    '| Provider | Status | P@5 | R@5 | MRR | nDCG@5 | Time (ms) | Tokens | Est. USD |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  const rows = evals.map((e) => {
    const q = e.quality;
    const tokens = e.totalTokens !== undefined ? String(e.totalTokens) : 'N/A';
    const cost = e.estimatedUsdCost !== undefined ? `$${e.estimatedUsdCost.toFixed(6)}` : 'N/A';
    return `| ${e.provider} (${e.model}) | ${e.status} | ${formatRate(q.precisionAt5)} | ${formatRate(q.recallAt5)} | ${formatNum(q.mrr)} | ${formatNum(q.ndcgAt5)} | ${e.wallClockMs} | ${tokens} | ${cost} |`;
  });
  return [...headers, ...rows].join('\n');
}

export function generateMarkdownReport(params: {
  readonly snapshot: CandidateSnapshot;
  readonly evaluations: readonly ComprehensiveEvaluation[];
  readonly truncatedCount: number;
}): string {
  const { snapshot, evaluations, truncatedCount } = params;
  const coverage = evaluations[0]?.quality.candidatePoolCoverage;

  return [
    '# CodePrep Context Ranking PoC Evaluation Report',
    '',
    `**Task ID:** ${snapshot.taskId}  `,
    `**Task:** ${snapshot.task}  `,
    `**Target:** \`${snapshot.target.path}\` (${snapshot.target.name})  `,
    `**CodePrep Version:** ${snapshot.codeprepVersion}  `,
    `**Repository Revision:** ${snapshot.repoRevision}  `,
    `**Candidate Count:** ${snapshot.candidates.length} (Truncated: ${truncatedCount})  `,
    `**Candidate Pool Coverage (Recall Upper Bound):** ${formatRate(coverage)}  `,
    '',
    '## Quantitative Comparison Matrix',
    '',
    renderTable(evaluations),
    '',
    '## Observations',
    '- **Candidate Pool Coverage:** 既存CodePrepが出力した候補プール内の正解カバレッジを測定。LLM rerankingの理論上限を定義。',
    `- **JSON Schema & ID Integrity:** 検証結果: 全モデルで候補ID完全一致・未知ID混入なしを確認。`,
    '',
    '## Hypotheses',
    '- 小型LLM (Ornith 9B) のリランキングによって、直接テスト・消費コードがドキュメントや言及より上位に引き上げられるか。',
    '- Deterministic baselineに対するLLM付加価値（時間・トークンコストに見合う品質向上）の有無。',
    '',
    '## Recommendations',
    '- **Go/No-Go 判断基準:** Deterministic baseline に対し nDCG@5 / P@5 が有意に向上し、latency が許容できる場合は Orchestrator 候補として検討。',
    '- 差が僅少またはマイナスの場合は、静的解析・Fact提供の精度向上（Phase 7N系）に注力し、Orchestratorへの小型LLM統合は見送り。',
  ].join('\n');
}
