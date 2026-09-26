/*
 * Copyright 2026 CodePrep Contributors
 */
import type {
  CanonicalArtifactRole,
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
  CanonicalProjectionRole,
} from '../contract/CanonicalResultModel';
import { compareCandidatesDeterministically } from './analysisOrdering';

export interface RawRelationCandidate {
  readonly path: string;
  readonly relationType: string;
  readonly direction: 'incoming' | 'outgoing';
  readonly score: number;
  readonly role: CanonicalArtifactRole;
  readonly projectionRole: CanonicalProjectionRole;
  readonly reason: string;
  readonly evidence: readonly CanonicalEvidenceDto[];
}

function resolveProjectionRole(
  role: CanonicalArtifactRole,
  relationTypes: readonly string[]
): CanonicalProjectionRole {
  if (role === 'DOC' || relationTypes.every((r) => r === 'mentions')) {
    return 'RECALL_RESERVE';
  }
  if (role === 'TEST' || relationTypes.includes('tests')) {
    return 'SUPPORTING';
  }
  return 'PRIMARY';
}

function deduplicateEvidences(evidences: readonly CanonicalEvidenceDto[]): CanonicalEvidenceDto[] {
  const seen = new Set<string>();
  const result: CanonicalEvidenceDto[] = [];
  for (const ev of evidences) {
    const key = ev.id ?? `${ev.kind}:${ev.path}->${ev.relatedPath ?? ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(ev);
    }
  }
  return result;
}

function mergeGroup(path: string, group: readonly RawRelationCandidate[]): CanonicalCandidateDto {
  const maxScore = Math.max(...group.map((g) => g.score));
  const isDocOnly = group.every((g) => g.role === 'DOC' || g.relationType === 'mentions');
  const corroborationBonus = group.length > 1 && !isDocOnly ? Math.min(10, (group.length - 1) * 3) : 0;
  const score = Math.min(100, maxScore + corroborationBonus);

  const bestItem = [...group].sort((a, b) => b.score - a.score)[0]!;
  const reasons = Array.from(new Set(group.map((g) => g.reason)));
  const allEvidences = deduplicateEvidences(group.flatMap((g) => g.evidence));
  const relationTypes = group.map((g) => g.relationType);
  const projectionRole = resolveProjectionRole(bestItem.role, relationTypes);

  return {
    id: path,
    path,
    relativePath: path,
    score,
    discoveryScore: score,
    relevanceScore: score,
    rank: 1,
    role: bestItem.role,
    projectionRole,
    source: 'deterministic',
    reasons,
    matchedTerms: [],
    evidence: allEvidences,
  };
}

export function aggregateCandidates(
  items: readonly RawRelationCandidate[],
  limit?: number
): CanonicalCandidateDto[] {
  const groups = new Map<string, RawRelationCandidate[]>();
  for (const item of items) {
    if (!item.path) continue;
    const existing = groups.get(item.path);
    if (existing) {
      existing.push(item);
    } else {
      groups.set(item.path, [item]);
    }
  }

  const merged = Array.from(groups.entries()).map(([p, g]) => mergeGroup(p, g));
  const sorted = merged.sort(compareCandidatesDeterministically);
  const sliced = typeof limit === 'number' ? sorted.slice(0, limit) : sorted;
  return sliced.map((c, i) => ({ ...c, rank: i + 1 }));
}
