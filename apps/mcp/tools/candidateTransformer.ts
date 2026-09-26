import type { EnrichedEntryPointCandidate } from '../../../src/features/repository-context/domain/CandidateEvidence';
import type { McpDiscoveredCandidateDto } from '../types';
import { toRepositoryRelativePosixPath } from '../../../src/shared/path/pathNormalization';

export function transformCandidates(enriched: readonly EnrichedEntryPointCandidate[], ws?: string): readonly McpDiscoveredCandidateDto[] {
  return enriched.map((item) => ({
    relativePath: toRepositoryRelativePosixPath(item.candidate.relativePath, ws),
    discoveryScore: item.candidate.score,
    relevanceScore: item.candidate.relevanceScore ?? item.candidate.score,
    rank: item.candidate.rank,
    role: item.candidate.role,
    source: item.candidate.source,
    supportScore: item.supportScore,
    reasons: item.candidate.canonicalReasons ?? item.candidate.reasons,
    matchedTerms: item.candidate.matchedTerms,
    evidence: item.evidence.map((ev) => ({
      kind: ev.kind,
      relatedPath: ev.relatedPath ? toRepositoryRelativePosixPath(ev.relatedPath, ws) : undefined,
      relatedSymbol: ev.relatedSymbol,
      score: ev.score,
      detail: ev.detail,
    })),
  }));
}

