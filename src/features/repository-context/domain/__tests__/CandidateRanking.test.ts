import { describe, expect, it } from 'vitest';
import { rankCandidates, topOfBothRankings } from '../discovery/CandidateRanking';
import type { EntryPointCandidateReason } from '../discovery/EntryPointCandidate';
import { mergeCandidateEvidences } from '../discovery/EntryPointCandidateScorer';
import { categorizeForRanking } from '../discovery/RankedFileCategory';

const candidates = (entries: Readonly<Record<string, EntryPointCandidateReason>>) =>
  mergeCandidateEvidences(Object.entries(entries).map(([relativePath, reason]) => ({ projectId: 'p', relativePath, reason })));
const order = (task: string, entries: Readonly<Record<string, EntryPointCandidateReason>>, limit = 10) =>
  rankCandidates(candidates(entries), { task, limit }).map((c) => c.relativePath);

const MIXED = {
  'docs/limit.md': 'textMatch', 'src/limit.test.ts': 'textMatch', 'config/limit.yaml': 'textMatch', 'src/z.ts': 'textMatch',
} as const;

describe('ranking of candidates', () => {
  it('puts code ahead of files the task does not ask for, without dropping them', () => {
    expect(order('fix the limit', MIXED)).toEqual(['src/z.ts', 'config/limit.yaml', 'docs/limit.md', 'src/limit.test.ts']);
  });

  it.each([
    ['add tests for the limit', 'src/limit.test.ts'],
    ['上限のテストを追加する', 'src/limit.test.ts'],
    ['update the docs on the limit', 'docs/limit.md'],
    ['上限の手順書を直す', 'docs/limit.md'],
    ['change the yaml setting', 'config/limit.yaml'],
    ['CIの設定を直す', 'config/limit.yaml'],
  ])('does not lower what "%s" asks for', (task, wanted) => {
    expect(order(task, MIXED).indexOf(wanted)).toBeLessThan(order('fix the limit', MIXED).indexOf(wanted));
  });

  it('keeps exact matches and pins first, whatever the file is', () => {
    expect(order('fix', { ...MIXED, 'notes.md': 'manualPin', 'docs/name.md': 'exactFilenameMatch' }).slice(0, 2))
      .toEqual(['notes.md', 'docs/name.md']);
  });

  it('numbers the ranks, cuts to the limit and leaves scores alone', () => {
    const ranked = rankCandidates(candidates(MIXED), { task: 'fix', limit: 2 });

    expect(ranked.map((c) => [c.rank, c.score])).toEqual([[1, 35], [2, 35]]);
  });

  it('drops excluded files before cutting to the limit', () => {
    const entries = { 'node_modules/pkg/index.js': 'exactFilenameMatch', 'assets/icon.png': 'filenameMatch', 'src/app.ts': 'textMatch' } as const;

    expect(order('fix', entries, 1)).toEqual(['src/app.ts']);
  });

  it.each([
    ['src/a.ts', 'code'], ['pkg/__tests__/a.ts', 'test'], ['tests/test_a.py', 'test'], ['a.spec.js', 'test'],
    ['README.md', 'document'], ['logs/run.jsonl', 'other'], ['package.json', 'other'],
  ])('reads %s as %s', (path, category) => {
    expect(categorizeForRanking(path)).toBe(category);
  });
});

describe('topOfBothRankings', () => {
  const file = (n: number) => ({ projectId: 'p1', relativePath: `src/f${String(n).padStart(2, '0')}.ts` });
  const scored = Array.from({ length: 12 }, (_, i) => ({
    ...file(i), score: 100 - i, reasons: ['textMatch' as const], matchedTerms: [],
  }));

  it('keeps only the files within the first ten of both lists', () => {
    const fullText = [file(9), file(10), ...Array.from({ length: 8 }, (_, i) => file(20 + i)), file(0)];
    expect(topOfBothRankings(scored, fullText)).toEqual(['p1:src/f09.ts']);
  });

  it('is empty without full-text search', () => {
    expect(topOfBothRankings(scored, [])).toEqual([]);
  });
});

