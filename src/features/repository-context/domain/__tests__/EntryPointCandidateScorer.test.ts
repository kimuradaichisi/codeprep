// src/features/repository-context/domain/__tests__/EntryPointCandidateScorer.test.ts
import { describe, expect, it } from 'vitest';
import {
  calculateCandidateScore,
  mergeCandidateEvidences,
  sortEntryPointCandidates,
  filterEntryPointCandidates,
} from '../discovery/EntryPointCandidateScorer';
import type { EntryPointCandidate, EntryPointCandidateEvidence } from '../discovery/EntryPointCandidate';

describe('EntryPointCandidateScorer', () => {
  it('calculates score with no duplicate reasons', () => {
    const score = calculateCandidateScore(['filenameMatch', 'filenameMatch', 'textMatch']);
    // filenameMatch (60) + textMatch (35) = 95
    expect(score).toBe(95);
  });

  it('merges multiple evidences for the same file', () => {
    const evidences: EntryPointCandidateEvidence[] = [
      { projectId: 'p1', relativePath: 'src/Service.ts', reason: 'filenameMatch', matchedTerm: 'Service' },
      { projectId: 'p1', relativePath: 'src/Service.ts', reason: 'textMatch', matchedTerm: 'service' },
      { projectId: 'p1', relativePath: 'docs/guide.md', reason: 'headingMatch', matchedTerm: 'Guide' },
    ];

    const merged = mergeCandidateEvidences(evidences);
    expect(merged.length).toBe(2);

    const service = merged.find((c) => c.relativePath === 'src/Service.ts');
    expect(service).toBeDefined();
    expect(service?.score).toBe(95);
    expect(service?.reasons).toEqual(['filenameMatch', 'textMatch']);
    expect(service?.matchedTerms).toEqual(['Service', 'service']);
    expect(service?.kind).toBe('code');

    const doc = merged.find((c) => c.relativePath === 'docs/guide.md');
    expect(doc?.kind).toBe('document');
  });

  it('sorts candidates by explainable policy: exact match before symbol match, then lexical', () => {
    const candidates: EntryPointCandidate[] = [
      { projectId: 'p1', relativePath: 'b.ts', score: 60, reasons: ['filenameMatch'], matchedTerms: [] },
      { projectId: 'p1', relativePath: 'a.ts', score: 60, reasons: ['exactFilenameMatch'], matchedTerms: [] },
      { projectId: 'p1', relativePath: 'c.ts', score: 80, reasons: ['symbolLikeMatch'], matchedTerms: [] },
      { projectId: 'p1', relativePath: 'a2.ts', score: 60, reasons: ['filenameMatch'], matchedTerms: [] },
    ];

    const sorted = sortEntryPointCandidates(candidates);
    expect(sorted[0].relativePath).toBe('a.ts'); // Exact / Anchor Match tier 6
    expect(sorted[0].rank).toBe(1);
    expect(sorted[1].relativePath).toBe('c.ts'); // Symbol tier 3
    expect(sorted[1].rank).toBe(2);
    expect(sorted[2].relativePath).toBe('a2.ts'); // Lexical tier 2, 'a2' < 'b'
    expect(sorted[2].rank).toBe(3);
    expect(sorted[3].relativePath).toBe('b.ts'); // Lexical tier 2
    expect(sorted[3].rank).toBe(4);
  });

  it('demotes planning documents and comparison docs in favor of implementation', () => {
    const candidates: EntryPointCandidate[] = [
      {
        projectId: 'p1',
        relativePath: '.ai/plans/feature-plan.md',
        score: 70,
        relevanceScore: 18,
        reasons: ['textMatch', 'headingMatch'],
        matchedTerms: [],
      },
      {
        projectId: 'p1',
        relativePath: 'src/features/feature.ts',
        score: 35,
        relevanceScore: 22,
        reasons: ['textMatch'],
        matchedTerms: [],
      },
      {
        projectId: 'p1',
        relativePath: 'comparison/other-tool.md',
        score: 70,
        relevanceScore: 18,
        reasons: ['textMatch'],
        matchedTerms: [],
      },
    ];

    const sorted = sortEntryPointCandidates(candidates);
    expect(sorted[0].relativePath).toBe('src/features/feature.ts');
    expect(sorted[1].relativePath).toBe('.ai/plans/feature-plan.md');
    expect(sorted[2].relativePath).toBe('comparison/other-tool.md');
  });

  it('populates role, relevanceScore, canonicalReasons, and source on merge', () => {
    const evidences: EntryPointCandidateEvidence[] = [
      { projectId: 'p1', relativePath: 'src/Service.ts', reason: 'symbolLikeMatch', matchedTerm: 'Service' },
      { projectId: 'p1', relativePath: 'src/__tests__/Service.test.ts', reason: 'relatedTestMatch' },
      { projectId: 'p1', relativePath: '.ai/plans/spec.md', reason: 'textMatch' },
    ];

    const merged = mergeCandidateEvidences(evidences);
    const service = merged.find((c) => c.relativePath === 'src/Service.ts');
    expect(service?.role).toBe('IMPLEMENTATION');
    expect(service?.canonicalReasons).toContain('symbol-definition-match');
    expect(service?.relevanceScore).toBeGreaterThan(0);

    const testFile = merged.find((c) => c.relativePath === 'src/__tests__/Service.test.ts');
    expect(testFile?.role).toBe('TEST');
    expect(testFile?.canonicalReasons).toContain('related-test');

    const plan = merged.find((c) => c.relativePath === '.ai/plans/spec.md');
    expect(plan?.role).toBe('DOC');
    expect(plan?.relevanceScore).toBeLessThanOrEqual(30);
  });

  it('filters out ignored candidates and respects max limit', () => {
    const candidates: EntryPointCandidate[] = [
      { projectId: 'p1', relativePath: 'node_modules/pkg/index.js', score: 100, reasons: ['exactFilenameMatch'], matchedTerms: [] },
      { projectId: 'p1', relativePath: 'src/app.ts', score: 50, reasons: ['textMatch'], matchedTerms: [] },
      { projectId: 'p1', relativePath: 'assets/icon.png', score: 70, reasons: ['filenameMatch'], matchedTerms: [] },
    ];

    const filtered = filterEntryPointCandidates(candidates, 10);
    expect(filtered.length).toBe(1);
    expect(filtered[0].relativePath).toBe('src/app.ts');
  });
});

