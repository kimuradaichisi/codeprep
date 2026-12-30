import type { EntryPointCandidate } from './EntryPointCandidate';
import { isExactCandidate, isIgnoredCandidate, sortEntryPointCandidates } from './EntryPointCandidateScorer';
import { categorizeForRanking, requestedCategories } from './RankedFileCategory';

/** Reciprocal rank fusion: an entry at position n of a list adds 1 / (k + n). */
const FUSION_K = 60;
/** Applied to documents, tests, settings and other files the task does not ask for. */
const UNREQUESTED_WEIGHT = 0.7;

const keyOf = (candidate: EntryPointCandidate): string => `${candidate.projectId}:${candidate.relativePath}`;

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Orders candidates by their position in the order by score, lowered for files the task does not
 * ask for. Exact matches and pins stay ahead of everything else.
 */
export const rankCandidates = (
  candidates: readonly EntryPointCandidate[],
  task: string,
  limit: number
): readonly EntryPointCandidate[] => {
  const byScore = sortEntryPointCandidates(candidates.filter((c) => !isIgnoredCandidate(c.relativePath)));
  const requested = requestedCategories(task);
  const weighted = byScore.map((candidate, index) => {
    const weight = requested.has(categorizeForRanking(candidate.relativePath)) ? 1 : UNREQUESTED_WEIGHT;
    return { candidate, fused: weight / (FUSION_K + index + 1), first: isExactCandidate(candidate) };
  });
  weighted.sort((a, b) =>
    Number(b.first) - Number(a.first) || b.fused - a.fused || compareText(keyOf(a.candidate), keyOf(b.candidate)));
  return Object.freeze(weighted.slice(0, limit).map(({ candidate }, index) => ({ ...candidate, rank: index + 1 })));
};
