/*
 * Copyright 2026 CodePrep Contributors
 *
 * QA independent checks for #81: only the close-score condition is excused by agreeing rankings.
 */
import { describe, expect, it } from 'vitest';
import type { EnrichedEntryPointCandidate } from '../discovery/CandidateEvidence';
import { evaluateContextConfidence } from '../discovery/ContextConfidenceEvaluator';

const candidate = (relativePath: string, score: number, supportScore = 30, projectId = 'p'): EnrichedEntryPointCandidate => ({
  candidate: { projectId, relativePath, score, reasons: ['textMatch'], matchedTerms: ['term'] },
  evidence: [],
  supportScore,
});
const close = [candidate('src/a.ts', 50), candidate('src/b.ts', 49)];
const judge = (candidates: readonly EnrichedEntryPointCandidate[], topOfBothRankings?: readonly string[], searchUnavailable = false) =>
  evaluateContextConfidence({ candidates, topOfBothRankings, searchUnavailable });

describe('#81 agreeing rankings (QA)', () => {
  it('lifts close scores to medium only when the first candidate is agreed on', () => {
    expect(judge(close, ['p:src/a.ts']).level).toBe('medium');
    expect(judge(close, ['p:src/b.ts']).reasons).toContain('closeCandidateScores');
    expect(judge(close, []).level).toBe('low');
    expect(judge(close).level).toBe('low');
  });

  it('does not take the same path in another project for agreement', () => {
    expect(judge(close, ['other:src/a.ts']).level).toBe('low');
  });

  it('keeps the other low conditions', () => {
    const agreed = ['p:src/a.ts'];
    const spread = [candidate('src/a.ts', 50), candidate('lib/b.ts', 49), candidate('docs/c.md', 48)];
    const weak = [candidate('src/a.ts', 50, 14), candidate('src/b.ts', 49)];
    expect(judge(spread, agreed).reasons).toEqual(['distributedCandidates']);
    expect(judge(weak, agreed).reasons).toEqual(['weakStructuralSupport']);
    expect(judge(close, agreed, true).level).toBe('low');
    expect(judge([], agreed).level).toBe('low');
  });

  it('does not make anything high', () => {
    const strong = [candidate('src/a.ts', 90, 60), candidate('src/b.ts', 89)];
    expect(judge(strong, ['p:src/a.ts']).level).toBe('medium');
  });
});
