// src/features/repository-context/application/contract/__tests__/canonicalResultMapper.test.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import { toCanonicalCandidate, toCanonicalCandidates } from '../canonicalResultMapper';
import type { EnrichedEntryPointCandidate } from '../../../domain/discovery/CandidateEvidence';

describe('canonicalResultMapper', () => {
  it('maps candidate to canonical format with POSIX path, dual aliases, and normalized reasons', () => {
    const enriched: EnrichedEntryPointCandidate = {
      candidate: {
        projectId: 'p1',
        relativePath: 'src\\features\\Service.ts',
        score: 95,
        relevanceScore: 60,
        rank: 1,
        role: 'IMPLEMENTATION',
        source: 'deterministic',
        reasons: ['exactFilenameMatch'],
        canonicalReasons: ['exact-anchor-match'],
        matchedTerms: ['Service'],
      },
      supportScore: 40,
      evidence: [
        {
          kind: 'relatedTest',
          projectId: 'p1',
          candidatePath: 'src\\features\\Service.ts',
          relatedPath: 'src\\features\\__tests__\\Service.test.ts',
          detail: 'matching test',
        },
      ],
    };

    const res = toCanonicalCandidate(enriched, 'D:/git/codeprep');
    expect(res.id).toBe('src/features/Service.ts');
    expect(res.path).toBe('src/features/Service.ts');
    expect(res.relativePath).toBe('src/features/Service.ts');
    expect(res.score).toBe(95);
    expect(res.discoveryScore).toBe(95);
    expect(res.relevanceScore).toBe(60);
    expect(res.rank).toBe(1);
    expect(res.role).toBe('IMPLEMENTATION');
    expect(res.reasons).toEqual(['exact-anchor-match']);
    expect(res.evidence?.[0].relatedPath).toBe('src/features/__tests__/Service.test.ts');
  });

  it('transforms list of candidates immutably', () => {
    const list: readonly EnrichedEntryPointCandidate[] = [
      {
        candidate: {
          projectId: 'p1',
          relativePath: 'app.ts',
          score: 80,
          reasons: ['textMatch'],
          matchedTerms: [],
        },
        supportScore: 0,
        evidence: [],
      },
    ];

    const mapped = toCanonicalCandidates(list);
    expect(mapped.length).toBe(1);
    expect(mapped[0].relevanceScore).toBe(80);
    expect(mapped[0].reasons).toEqual(['lexical-match']);
    expect(mapped[0].path).toBe('app.ts');
  });
});
