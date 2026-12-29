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
import { compareByProximity } from './pathProximity';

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

function filterEffectiveGroup(group: readonly RawRelationCandidate[]): readonly RawRelationCandidate[] {
  const hasResolved = group.some((g) =>
    ['imports', 'reexports', 'calls', 'tests'].includes(g.relationType)
  );
  return hasResolved ? group.filter((g) => g.relationType !== 'unresolved-reference') : group;
}

function calculateGroupScore(group: readonly RawRelationCandidate[]): number {
  const maxScore = Math.max(...group.map((g) => g.score));
  const isDocOnly = group.every((g) => g.role === 'DOC' || g.relationType === 'mentions');
  const bonus = group.length > 1 && !isDocOnly ? Math.min(10, (group.length - 1) * 3) : 0;
  return Math.min(100, maxScore + bonus);
}

function mergeGroup(path: string, group: readonly RawRelationCandidate[]): CanonicalCandidateDto {
  const effective = filterEffectiveGroup(group);
  const score = calculateGroupScore(effective);
  const bestItem = [...effective].sort((a, b) => b.score - a.score)[0]!;
  const reasons = Array.from(new Set(effective.map((g) => g.reason)));
  const evidence = deduplicateEvidences(effective.flatMap((g) => g.evidence));
  const projectionRole = resolveProjectionRole(bestItem.role, effective.map((g) => g.relationType));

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
    evidence,
  };
}

export function aggregateCandidates(
  items: readonly RawRelationCandidate[],
  limit?: number,
  targetPath = ''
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
  const nearer = compareByProximity(targetPath);
  const sorted = merged.sort((a, b) => compareCandidatesDeterministically(a, b, nearer));
  const sliced = typeof limit === 'number' ? sorted.slice(0, limit) : sorted;
  return sliced.map((c, i) => ({ ...c, rank: i + 1 }));
}
