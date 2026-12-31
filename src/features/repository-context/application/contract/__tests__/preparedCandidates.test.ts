import { describe, expect, it } from 'vitest';
import type { CandidateEvidence, CandidateEvidenceKind, EnrichedEntryPointCandidate } from '../../../domain/discovery/CandidateEvidence';
import { toPreparedCandidates } from '../preparedCandidates';

const evidence = (kind: CandidateEvidenceKind, name: string, score?: number): CandidateEvidence => ({
  kind,
  projectId: 'p',
  candidatePath: 'src/a.ts',
  relatedPath: `src/${name}.ts`,
  detail: name,
  score,
});

const enriched = (path: string, items: readonly CandidateEvidence[]): EnrichedEntryPointCandidate => ({
  candidate: {
    projectId: 'p',
    relativePath: path,
    score: 1,
    rank: 1,
    role: 'IMPLEMENTATION',
    artifactRole: 'IMPLEMENTATION',
    reasons: [],
    matchedTerms: [],
  } as unknown as EnrichedEntryPointCandidate['candidate'],
  evidence: items,
  supportScore: 0,
});

const dependencies = (count: number): readonly CandidateEvidence[] =>
  Array.from({ length: count }, (_, i) => evidence('dependency', `dep${i}`));

const names = (items: readonly { detail?: string }[]): readonly (string | undefined)[] => items.map((e) => e.detail);

describe('toPreparedCandidates', () => {
  it.each([4, 5])('keeps all %i items and does not warn', (count) => {
    const result = toPreparedCandidates([enriched('src/a.ts', dependencies(count))]);

    expect(result.candidates[0].evidence).toHaveLength(count);
    expect(result.warnings).toEqual([]);
  });

  it('keeps 5 of 6 items and warns', () => {
    const result = toPreparedCandidates([enriched('src/a.ts', dependencies(6))]);

    expect(names(result.candidates[0].evidence)).toEqual(['dep0', 'dep1', 'dep2', 'dep3', 'dep4']);
    expect(result.warnings).toEqual([
      'RESULTS_TRUNCATED: Evidence is limited to 5 items per candidate (left out: 1; candidates affected: 1). Run related or inspect on a candidate to see its dependencies and tests.',
    ]);
  });

  it('warns once for several candidates', () => {
    const result = toPreparedCandidates([
      enriched('src/a.ts', dependencies(7)),
      enriched('src/b.ts', dependencies(2)),
      enriched('src/c.ts', dependencies(6)),
    ]);

    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('left out: 3; candidates affected: 2');
  });

  it('keeps tests, then dependencies, then the most frequent co-changes, in the order they had', () => {
    const items = [
      evidence('dependency', 'dep0'),
      evidence('dependency', 'dep1'),
      evidence('directoryProximity', 'near'),
      evidence('gitCoChange', 'rare', 1),
      evidence('gitCoChange', 'often', 9),
      evidence('gitCoChange', 'some', 4),
      evidence('markdownLink', 'link'),
      evidence('relatedTest', 'test'),
    ];

    const result = toPreparedCandidates([enriched('src/a.ts', items)]);

    expect(names(result.candidates[0].evidence)).toEqual(['dep0', 'dep1', 'often', 'some', 'test']);
  });

  it('fills the remaining places with the other kinds', () => {
    const items = [evidence('directoryProximity', 'near'), ...dependencies(3), evidence('markdownLink', 'link'), evidence('symbolSupport', 'sym')];

    const result = toPreparedCandidates([enriched('src/a.ts', items)]);

    expect(names(result.candidates[0].evidence)).toEqual(['near', 'dep0', 'dep1', 'dep2', 'link']);
  });

  it('returns nothing for no candidates', () => {
    expect(toPreparedCandidates([])).toEqual({ candidates: [], warnings: [] });
  });
});
