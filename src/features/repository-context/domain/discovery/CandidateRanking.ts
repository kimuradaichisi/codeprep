import type { EntryPointCandidate, EntryPointCandidateEvidence, EntryPointCandidateReason } from './EntryPointCandidate';
import {
  isExactCandidate,
  isIgnoredCandidate,
  mergeCandidateEvidences,
  sortEntryPointCandidates,
} from './EntryPointCandidateScorer';
import { categorizeForRanking, requestedCategories } from './RankedFileCategory';

/** Reciprocal rank fusion: an entry at position n of a list adds 1 / (k + n). */
const FUSION_K = 60;
/** Applied to documents, tests, settings and other files the task does not ask for. */
const UNREQUESTED_WEIGHT = 0.7;

type FileRef = Readonly<{ projectId: string; relativePath: string }>;

export type RankingInput = Readonly<{
  task: string;
  limit: number;
  /** Files found by full-text search, best first. */
  fullText?: readonly FileRef[];
  customWeights?: Partial<Record<EntryPointCandidateReason, number>>;
}>;

/** How far down each list a file still counts as found near the top by it. */
const AGREEMENT_DEPTH = 10;

const keyOf = ({ projectId, relativePath }: FileRef): string => `${projectId}:${relativePath}`;

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const positions = (entries: readonly FileRef[]): ReadonlyMap<string, number> =>
  new Map(entries.map((entry, index) => [keyOf(entry), 1 / (FUSION_K + index + 1)]));

const orderByScore = (candidates: readonly EntryPointCandidate[]): readonly EntryPointCandidate[] =>
  sortEntryPointCandidates(candidates.filter((c) => !isIgnoredCandidate(c.relativePath)));

/** Keys of the files near the top of both lists: the order by score and full-text search. */
export const topOfBothRankings = (
  candidates: readonly EntryPointCandidate[],
  fullText: readonly FileRef[]
): readonly string[] => {
  const byText = new Set(fullText.slice(0, AGREEMENT_DEPTH).map(keyOf));
  return Object.freeze(orderByScore(candidates).slice(0, AGREEMENT_DEPTH).map(keyOf).filter((key) => byText.has(key)));
};

/** Files that only full-text search found become candidates of their own. */
const onlyInFullText = (known: ReadonlyMap<string, number>, input: RankingInput): readonly EntryPointCandidate[] => {
  const evidences: readonly EntryPointCandidateEvidence[] = (input.fullText ?? [])
    .filter((hit) => !known.has(keyOf(hit)))
    .map((hit) => ({ ...hit, reason: 'lexicalMatch' }));
  return mergeCandidateEvidences(evidences, input.customWeights);
};

/**
 * Orders candidates by their position in two lists, the order by score and full-text search, lowered
 * for files the task does not ask for. Exact matches and pins stay ahead of everything else.
 */
export const rankCandidates = (
  candidates: readonly EntryPointCandidate[],
  input: RankingInput
): readonly EntryPointCandidate[] => {
  const byScore = orderByScore(candidates);
  const scoreRanks = positions(byScore);
  const textRanks = positions(input.fullText ?? []);
  const requested = requestedCategories(input.task);
  const weighted = [...byScore, ...onlyInFullText(scoreRanks, input)].map((candidate) => {
    const weight = requested.has(categorizeForRanking(candidate.relativePath)) ? 1 : UNREQUESTED_WEIGHT;
    const sum = (scoreRanks.get(keyOf(candidate)) ?? 0) + (textRanks.get(keyOf(candidate)) ?? 0);
    return { candidate, fused: sum * weight, first: isExactCandidate(candidate) };
  });
  weighted.sort((a, b) =>
    Number(b.first) - Number(a.first) || b.fused - a.fused || compareText(keyOf(a.candidate), keyOf(b.candidate)));
  return Object.freeze(weighted.slice(0, input.limit).map(({ candidate }, index) => ({ ...candidate, rank: index + 1 })));
};
