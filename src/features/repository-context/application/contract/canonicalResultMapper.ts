// src/features/repository-context/application/contract/canonicalResultMapper.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { EnrichedEntryPointCandidate, CandidateEvidence } from '../../domain/discovery/CandidateEvidence';
import { toCanonicalReasonName } from '../../domain/discovery/EntryPointCandidate';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import type { CanonicalCandidateDto, CanonicalEvidenceDto } from './CanonicalResultModel';

function mapSingleEvidence(
  ev: CandidateEvidence,
  candidatePath: string,
  workspaceRoot?: string
): CanonicalEvidenceDto {
  const normRelated = ev.relatedPath ? toRepositoryRelativePosixPath(ev.relatedPath, workspaceRoot) : undefined;
  return {
    id: `${ev.kind}:${candidatePath}:${normRelated ?? ''}`,
    kind: ev.kind,
    path: candidatePath,
    relatedPath: normRelated,
    relatedSymbol: ev.relatedSymbol,
    score: ev.score,
    detail: ev.detail,
    startLine: ev.startLine,
    endLine: ev.endLine,
  };
}

export function toCanonicalCandidate(
  item: EnrichedEntryPointCandidate,
  workspaceRoot?: string
): CanonicalCandidateDto {
  const posixPath = toRepositoryRelativePosixPath(item.candidate.relativePath, workspaceRoot);
  const reasons = item.candidate.canonicalReasons ?? item.candidate.reasons.map(toCanonicalReasonName);
  const evidence = item.evidence.map((ev) => mapSingleEvidence(ev, posixPath, workspaceRoot));

  return {
    id: posixPath,
    path: posixPath,
    relativePath: posixPath,
    score: item.candidate.score,
    discoveryScore: item.candidate.score,
    relevanceScore: item.candidate.relevanceScore ?? item.candidate.score,
    rank: item.candidate.rank,
    role: item.candidate.role,
    source: item.candidate.source ?? 'deterministic',
    supportScore: item.supportScore,
    reasons,
    matchedTerms: item.candidate.matchedTerms,
    evidence,
  };
}

export function toCanonicalCandidates(
  enriched: readonly EnrichedEntryPointCandidate[],
  workspaceRoot?: string
): readonly CanonicalCandidateDto[] {
  return Object.freeze(enriched.map((item) => toCanonicalCandidate(item, workspaceRoot)));
}
