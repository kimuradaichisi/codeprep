/**
 * What a file is, for ranking only. The public `role` and `kind` of a candidate are not changed.
 * Judged by extensions and the usual places of tests, never by folder names of one repository.
 */
export type RankedFileCategory = 'code' | 'test' | 'document' | 'other';

const TEST = /\.(test|spec)\.[a-z0-9]+$|(^|\/)(__tests__|tests?)\/|(^|\/)test_[^/]*\.py$/;
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|vue|svelte|py|go|rs|java|c|cpp|h|hpp|cs|rb|php|swift|kt|sh|ps1|sql|html|css|scss)$/;
const DOCUMENT = /\.(md|mdx|markdown|txt|rst)$/;

export const categorizeForRanking = (path: string): RankedFileCategory => {
  const lower = path.toLowerCase();
  if (TEST.test(lower)) return 'test';
  if (CODE.test(lower)) return 'code';
  return DOCUMENT.test(lower) ? 'document' : 'other';
};

const REQUESTS: readonly Readonly<[RankedFileCategory, RegExp]>[] = [
  ['test', /\btests?\b|\bspec\b|テスト/],
  ['document', /\bdocs?\b|readme|changelog|document|文書|ドキュメント|仕様書|手順書|\.md/],
  ['other', /config|\bjson\b|ya?ml|設定|\bci\b|workflow/],
];

/** The categories the task asks for. Code is always wanted. */
export const requestedCategories = (task: string): ReadonlySet<RankedFileCategory> => {
  const lower = task.toLowerCase();
  const asked = REQUESTS.filter(([, words]) => words.test(lower)).map(([category]) => category);
  return new Set<RankedFileCategory>(['code', ...asked]);
};
