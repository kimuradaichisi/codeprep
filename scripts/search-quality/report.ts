import { countEvaluationData, rankOf, summarize, type TaskOutcome } from './metrics';

export type MeasurementEnvironment = Readonly<{
  commit: string;
  uncommittedCount: number;
  ripgrepAvailable: boolean;
  semanticEntryCount: number;
}>;

const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;

function describeEnvironment(env: MeasurementEnvironment): readonly string[] {
  const uncommitted = env.uncommittedCount > 0 ? `あり（${env.uncommittedCount} 件）` : 'なし';
  const ripgrep = env.ripgrepAvailable ? '利用可' : '利用不可（本文・シンボル一致が無効。基準値と比較不可）';
  const semantic = env.semanticEntryCount > 0
    ? `影響の可能性あり（索引 ${env.semanticEntryCount} 件。Ollama の稼働状態で順位が変わりうる）`
    : '影響なし（索引がないため使われない）';
  return [`commit: ${env.commit}`, `未コミット変更: ${uncommitted}`, `ripgrep: ${ripgrep}`, `セマンティック検索: ${semantic}`];
}

function describeSummary(outcomes: readonly TaskOutcome[]): readonly string[] {
  const summary = summarize(outcomes);
  const counts = outcomes.map((o) => countEvaluationData(o.candidates));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const affected = counts.filter((count) => count > 0).length;
  return [
    `問題数: ${summary.scoredTasks}`,
    `Top1: ${percent(summary.top1)}`,
    `Hit@5: ${percent(summary.hit5)}`,
    `Recall@10: ${percent(summary.recall10)}`,
    `MRR: ${summary.mrr.toFixed(3)}（11 位以下は 0）`,
    `上位10件内の評価データ: 延べ ${total} 件（${affected} 問）`,
  ];
}

function describeTask(outcome: TaskOutcome): readonly string[] {
  const header = `${outcome.id}（評価データ ${countEvaluationData(outcome.candidates)} 件）`;
  const ranks = outcome.expected.map((path) => `  ${rankOf(path, outcome.candidates) ?? 'MISS'}\t${path}`);
  return [header, ...ranks];
}

export function formatReport(env: MeasurementEnvironment, outcomes: readonly TaskOutcome[]): string {
  return [
    ...describeEnvironment(env),
    '',
    ...describeSummary(outcomes),
    '',
    '問題ごとの正解の順位:',
    ...outcomes.flatMap(describeTask),
  ].join('\n');
}
