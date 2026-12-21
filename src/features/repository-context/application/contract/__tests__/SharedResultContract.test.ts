// src/features/repository-context/application/contract/__tests__/SharedResultContract.test.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import { toCanonicalCandidates } from '../canonicalResultMapper';
import type { EnrichedEntryPointCandidate } from '../../../domain/discovery/CandidateEvidence';
import type { CanonicalCandidateDto } from '../CanonicalResultModel';

describe('SharedResultContract', () => {
  const dummyEnriched: readonly EnrichedEntryPointCandidate[] = [
    {
      candidate: {
        projectId: 'proj-1',
        relativePath: 'src\\features\\checkout\\CheckoutService.ts',
        score: 100,
        relevanceScore: 90,
        rank: 1,
        role: 'IMPLEMENTATION',
        source: 'deterministic',
        reasons: ['exactFilenameMatch'],
        canonicalReasons: ['exact-anchor-match'],
        matchedTerms: ['CheckoutService'],
      },
      supportScore: 50,
      evidence: [
        {
          kind: 'dependency',
          projectId: 'proj-1',
          candidatePath: 'src\\features\\checkout\\CheckoutService.ts',
          relatedPath: 'src\\features\\payment\\PaymentGateway.ts',
          detail: 'direct dependency: PaymentGateway',
        },
      ],
    },
  ];

  it('guarantees POSIX path contract without backslashes', () => {
    const candidates = toCanonicalCandidates(dummyEnriched, 'D:/workspace');
    expect(candidates[0].path).toBe('src/features/checkout/CheckoutService.ts');
    expect(candidates[0].relativePath).toBe('src/features/checkout/CheckoutService.ts');
    expect(candidates[0].path).not.toContain('\\');
    expect(candidates[0].evidence?.[0].relatedPath).toBe('src/features/payment/PaymentGateway.ts');
    expect(candidates[0].evidence?.[0].relatedPath).not.toContain('\\');
  });

  it('provides traceable evidence ID and dual backward-compatible scores', () => {
    const candidates = toCanonicalCandidates(dummyEnriched);
    const candidate: CanonicalCandidateDto = candidates[0];

    // Dual scores for CLI (score) and MCP (discoveryScore)
    expect(candidate.score).toBe(100);
    expect(candidate.discoveryScore).toBe(100);
    expect(candidate.relevanceScore).toBe(90);

    // Evidence traceability
    expect(candidate.evidence?.[0].id).toBe(
      'dependency:src/features/checkout/CheckoutService.ts:src/features/payment/PaymentGateway.ts'
    );
  });

  it('ensures kebab-case reason codes', () => {
    const candidates = toCanonicalCandidates(dummyEnriched);
    for (const r of candidates[0].reasons) {
      expect(r).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });
});
