// src/features/repository-context/domain/EntryPointCandidateScorer.ts
import type {
  CandidateRole,
  CandidateSource,
  EntryPointCandidate,
  EntryPointCandidateEvidence,
  EntryPointCandidateReason,
} from './EntryPointCandidate';
import {
  resolveCandidateKind,
  resolveCandidateRole,
  toCanonicalReasonName,
} from './EntryPointCandidate';

export const REASON_WEIGHTS: Readonly<Record<EntryPointCandidateReason, number>> = {
  manualPin: 100,
  exactAnchorMatch: 100,
  exactFilenameMatch: 95,
  exactSymbolMatch: 90,
  symbolLikeMatch: 70,
  structuralReference: 65,
  filenameMatch: 60,
  pathAffinity: 50,
  relatedTestMatch: 45,
  headingMatch: 45,
  relatedDocMatch: 40,
  semanticMatch: 40,
  textMatch: 35,
  lexicalMatch: 35,
  pathMatch: 25,
  planningDocMatch: 10,
  comparisonDocMatch: 10,
};

export const isPlanningOrAuxiliaryDoc = (path: string): boolean => {
  const lower = path.toLowerCase();
  return (
    lower.startsWith('.ai/') ||
    lower.includes('/.ai/') ||
    lower.startsWith('comparison/') ||
    lower.includes('/comparison/') ||
    lower.startsWith('comparisons/') ||
    lower.includes('/comparisons/') ||
    lower.includes('/plans/') ||
    lower.endsWith('changelog.md') ||
    lower.endsWith('release_notes.md')
  );
};


export const calculateCandidateScore = (
  reasons: readonly EntryPointCandidateReason[],
  customWeights?: Partial<Record<EntryPointCandidateReason, number>>
): number => {
  const uniqueReasons = new Set(reasons);
  let total = 0;
  for (const reason of uniqueReasons) {
    total += customWeights?.[reason] ?? REASON_WEIGHTS[reason] ?? 0;
  }
  return total;
};

export const calculateRelevanceScore = (
  rawScore: number,
  reasons: readonly EntryPointCandidateReason[],
  path: string
): number => {
  const hasExact = reasons.some((r) =>
    r === 'exactAnchorMatch' || r === 'exactFilenameMatch' || r === 'manualPin' || r === 'exactSymbolMatch'
  );
  if (isPlanningOrAuxiliaryDoc(path) && !hasExact) {
    return Math.min(30, Math.max(5, Math.round(rawScore * 0.25)));
  }
  return Math.min(100, Math.max(1, Math.round((rawScore / 160) * 100)));
};

const EXACT_REASONS: ReadonlySet<EntryPointCandidateReason> = new Set([
  'exactAnchorMatch', 'exactFilenameMatch', 'manualPin', 'exactSymbolMatch',
]);

/** A match on the very name asked for, or a pin: these come before all other candidates. */
export const isExactCandidate = (candidate: Pick<EntryPointCandidate, 'reasons'>): boolean =>
  candidate.reasons.some((reason) => EXACT_REASONS.has(reason));

const resolvePriorityTier = (
  reasons: readonly EntryPointCandidateReason[],
  path: string
): number => {
  if (isExactCandidate({ reasons })) return 6;
  if (isPlanningOrAuxiliaryDoc(path)) return 1;
  if (reasons.includes('structuralReference')) return 5;
  if (reasons.includes('relatedTestMatch') || reasons.includes('relatedDocMatch')) return 4;
  if (reasons.includes('symbolLikeMatch') || reasons.includes('pathAffinity')) return 3;
  return 2;
};

const resolveCandidateSource = (reasons: readonly EntryPointCandidateReason[]): CandidateSource => {
  if (reasons.includes('manualPin')) return 'manual';
  if (reasons.length === 1 && reasons[0] === 'semanticMatch') return 'semantic';
  return 'deterministic';
};

type MergedMapEntry = {
  projectId: string;
  relativePath: string;
  reasons: Set<EntryPointCandidateReason>;
  matchedTerms: Set<string>;
};

const aggregateEvidences = (evidences: readonly EntryPointCandidateEvidence[]): Map<string, MergedMapEntry> => {
  const map = new Map<string, MergedMapEntry>();
  for (const ev of evidences) {
    const key = `${ev.projectId}:${ev.relativePath}`;
    const existing = map.get(key) ?? {
      projectId: ev.projectId,
      relativePath: ev.relativePath,
      reasons: new Set<EntryPointCandidateReason>(),
      matchedTerms: new Set<string>(),
    };
    existing.reasons.add(ev.reason);
    if (ev.matchedTerm) existing.matchedTerms.add(ev.matchedTerm);
    map.set(key, existing);
  }
  return map;
};

export const mergeCandidateEvidences = (
  evidences: readonly EntryPointCandidateEvidence[],
  customWeights?: Partial<Record<EntryPointCandidateReason, number>>
): readonly EntryPointCandidate[] => {
  const aggregated = aggregateEvidences(evidences);
  const result: EntryPointCandidate[] = [];
  for (const item of aggregated.values()) {
    const reasons = Object.freeze(Array.from(item.reasons));
    const matchedTerms = Object.freeze(Array.from(item.matchedTerms));
    const score = calculateCandidateScore(reasons, customWeights);
    const relevanceScore = calculateRelevanceScore(score, reasons, item.relativePath);
    const kind = resolveCandidateKind(item.relativePath);
    const role: CandidateRole = resolveCandidateRole(item.relativePath);
    const canonicalReasons = Object.freeze(reasons.map(toCanonicalReasonName));
    const source = resolveCandidateSource(reasons);

    result.push({
      projectId: item.projectId,
      relativePath: item.relativePath,
      score,
      relevanceScore,
      reasons,
      canonicalReasons,
      matchedTerms,
      kind,
      role,
      source,
    });
  }
  return Object.freeze(result);
};

const compareCandidates = (a: EntryPointCandidate, b: EntryPointCandidate): number => {
  const tierA = resolvePriorityTier(a.reasons, a.relativePath);
  const tierB = resolvePriorityTier(b.reasons, b.relativePath);
  if (tierB !== tierA) return tierB - tierA;

  const scoreA = a.relevanceScore ?? a.score;
  const scoreB = b.relevanceScore ?? b.score;
  if (scoreB !== scoreA) return scoreB - scoreA;

  if (b.score !== a.score) return b.score - a.score;
  return a.relativePath.localeCompare(b.relativePath);
};

export const sortEntryPointCandidates = (
  candidates: readonly EntryPointCandidate[]
): readonly EntryPointCandidate[] => {
  const sorted = [...candidates].sort(compareCandidates);
  return Object.freeze(
    sorted.map((c, idx) => ({
      ...c,
      rank: idx + 1,
    }))
  );
};

/** Cuts the list to `limit`, but never drops a candidate the caller pinned. Order is unchanged. */
export const limitKeepingPinned = (
  candidates: readonly EntryPointCandidate[],
  limit: number
): readonly EntryPointCandidate[] => {
  let room = limit - candidates.filter((c) => c.reasons.includes('manualPin')).length;
  const kept = candidates.filter((c) => c.reasons.includes('manualPin') || room-- > 0);
  return Object.freeze(kept.map((c, idx) => ({ ...c, rank: idx + 1 })));
};

export const filterEntryPointCandidates = (
  candidates: readonly EntryPointCandidate[],
  maxCandidates = 20
): readonly EntryPointCandidate[] => {
  const nonExcluded = candidates.filter((c) => !isIgnoredCandidate(c.relativePath));
  const sorted = sortEntryPointCandidates(nonExcluded);
  return Object.freeze(sorted.slice(0, maxCandidates));
};

export const isIgnoredCandidate = (path: string): boolean => {
  const lower = path.toLowerCase();
  return (
    lower.startsWith('node_modules/') ||
    lower.startsWith('dist/') ||
    lower.startsWith('out/') ||
    lower.startsWith('.git/') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.ico') ||
    lower.endsWith('.lock')
  );
};

