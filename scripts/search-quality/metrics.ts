export const RANK_LIMIT = 10;

const EVALUATION_DATA_PREFIXES = ['evaluation/', 'tests/evaluation/'] as const;

export type TaskOutcome = Readonly<{
  id: string;
  expected: readonly string[];
  candidates: readonly string[];
}>;

export type MetricSummary = Readonly<{
  scoredTasks: number;
  top1: number;
  hit5: number;
  recall10: number;
  mrr: number;
}>;

// Windows の ripgrep 経由の候補は区切りが「\」になるため、照合前にそろえる。件数と順序は変えない。
const toPosix = (path: string): string => path.replace(/\\/g, '/');

// 順位は 1 始まり。上位 RANK_LIMIT 件に無いものは undefined（MISS）。
export function rankOf(path: string, candidates: readonly string[]): number | undefined {
  const index = candidates.slice(0, RANK_LIMIT).map(toPosix).indexOf(path);
  return index < 0 ? undefined : index + 1;
}

export function countEvaluationData(candidates: readonly string[]): number {
  return candidates
    .slice(0, RANK_LIMIT)
    .map(toPosix)
    .filter((path) => EVALUATION_DATA_PREFIXES.some((prefix) => path.startsWith(prefix))).length;
}

function scoreTask(outcome: TaskOutcome): Omit<MetricSummary, 'scoredTasks'> {
  const ranks = outcome.expected
    .map((path) => rankOf(path, outcome.candidates))
    .filter((rank): rank is number => rank !== undefined);
  // 正解が 1 件も無い場合は Infinity となり、各指標は 0 になる。
  const best = Math.min(...ranks);
  return {
    top1: Number(best === 1),
    hit5: Number(best <= 5),
    recall10: ranks.length / outcome.expected.length,
    mrr: 1 / best,
  };
}

// 正解を持たない問題は分母に含めない。
export function summarize(outcomes: readonly TaskOutcome[]): MetricSummary {
  const scores = outcomes.filter((o) => o.expected.length > 0).map(scoreTask);
  const average = (key: 'top1' | 'hit5' | 'recall10' | 'mrr'): number =>
    scores.length === 0 ? 0 : scores.reduce((sum, s) => sum + s[key], 0) / scores.length;
  return {
    scoredTasks: scores.length,
    top1: average('top1'),
    hit5: average('hit5'),
    recall10: average('recall10'),
    mrr: average('mrr'),
  };
}
