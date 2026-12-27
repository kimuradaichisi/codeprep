import { describe, expect, it } from 'vitest';
import { countEvaluationData, rankOf, summarize } from '../metrics';

const fillers = (count: number): string[] => Array.from({ length: count }, (_, i) => `f${i}.ts`);

describe('ranking', () => {
  it('ranks from 1 and treats the 11th place as a miss', () => {
    expect(rankOf('a.ts', ['a.ts'])).toBe(1);
    expect(rankOf('a.ts', [...fillers(9), 'a.ts'])).toBe(10);
    expect(rankOf('a.ts', [...fillers(10), 'a.ts'])).toBeUndefined();
  });

  it('matches Windows-style candidate paths', () => {
    expect(rankOf('src/a.ts', ['x.ts', 'src\\a.ts'])).toBe(2);
    expect(countEvaluationData(['evaluation\\a.json'])).toBe(1);
  });

  it('counts evaluation data only within the top 10', () => {
    const paths = ['evaluation/a.json', 'tests/evaluation/b.json', 'src/evaluation/c.ts', ...fillers(7), 'evaluation/d.json'];
    expect(countEvaluationData(paths)).toBe(2);
  });
});

describe('summary', () => {
  it('uses the best rank for MRR and the found fraction for recall with multiple answers', () => {
    const summary = summarize([{ id: '1', expected: ['a.ts', 'b.ts', 'c.ts'], candidates: ['x.ts', 'a.ts', 'b.ts'] }]);
    expect(summary).toEqual({ scoredTasks: 1, top1: 0, hit5: 1, recall10: 2 / 3, mrr: 0.5 });
  });

  it('averages over tasks, scoring no candidates as zero', () => {
    const summary = summarize([
      { id: '1', expected: ['a.ts'], candidates: ['a.ts'] },
      { id: '2', expected: ['a.ts'], candidates: [] },
    ]);
    expect(summary).toEqual({ scoredTasks: 2, top1: 0.5, hit5: 0.5, recall10: 0.5, mrr: 0.5 });
  });

  it('counts 6th place for recall but not for Hit@5', () => {
    const summary = summarize([{ id: '1', expected: ['a.ts'], candidates: [...fillers(5), 'a.ts'] }]);
    expect(summary).toMatchObject({ hit5: 0, recall10: 1 });
  });

  it('excludes tasks without answers and returns zero when nothing is scored', () => {
    const summary = summarize([{ id: '1', expected: [], candidates: ['a.ts'] }]);
    expect(summary).toEqual({ scoredTasks: 0, top1: 0, hit5: 0, recall10: 0, mrr: 0 });
  });
});
