import type { EnrichedEntryPointCandidate } from '../../../src/features/repository-context/domain/discovery/CandidateEvidence';
import type { McpDiscoveredCandidateDto } from '../types';
import { toCanonicalCandidates } from '../../../src/features/repository-context/application/contract/canonicalResultMapper';

export function transformCandidates(enriched: readonly EnrichedEntryPointCandidate[], ws?: string): readonly McpDiscoveredCandidateDto[] {
  return toCanonicalCandidates(enriched, ws);
}


