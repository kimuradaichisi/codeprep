/*
 * Copyright 2026 CodePrep Contributors
 */
import type { DiscoverEntryPointCandidatesUseCase } from './DiscoverEntryPointCandidatesUseCase';
import type { EnrichEntryPointCandidatesUseCase } from './EnrichEntryPointCandidatesUseCase';
import type { AnalysisWarning } from '../ports';
import type { ContextConfidence } from '../../domain/discovery/ContextConfidence';
import type { EntryPointCandidate } from '../../domain/discovery/EntryPointCandidate';
import type { EnrichedEntryPointCandidate } from '../../domain/discovery/CandidateEvidence';
import { JUDGED_CANDIDATES } from '../../domain/discovery/ContextConfidence';
import { evaluateContextConfidence } from '../../domain/discovery/ContextConfidenceEvaluator';
import { limitKeepingPinned } from '../../domain/discovery/EntryPointCandidateScorer';
import { isSearchUnavailable } from '../contract/searchWarnings';

export type JudgedDiscoveryPorts = Readonly<{
  projectId: string;
  discoverUseCase: DiscoverEntryPointCandidatesUseCase;
  enrichUseCase: EnrichEntryPointCandidatesUseCase;
}>;

export type JudgedDiscoveryQuery = Readonly<{
  task: string;
  maxCandidates?: number;
  enrichTopN?: number;
  manualPinnedPaths?: readonly string[];
}>;

export type JudgedDiscovery = Readonly<{
  confidence: ContextConfidence;
  /** What the confidence was judged on. */
  evaluated: readonly EnrichedEntryPointCandidate[];
  /** What the caller gets: at most `maxCandidates`. */
  candidates: readonly EnrichedEntryPointCandidate[];
  searchWarnings: readonly AnalysisWarning[];
}>;

/**
 * Confidence is judged on at least the default number of candidates: a smaller
 * `maxCandidates` only shortens the returned list and must not hide competitors.
 */
export async function discoverJudgedCandidates(
  ports: JudgedDiscoveryPorts,
  query: JudgedDiscoveryQuery
): Promise<JudgedDiscovery> {
  const limit = query.maxCandidates ?? JUDGED_CANDIDATES;
  const { found, warnings, topOfBothRankings } = await discover(ports, query, Math.max(limit, JUDGED_CANDIDATES));
  const evaluated = await enrich(ports, query, found);
  const candidates = await enrichReturned(ports, query, limit, found, evaluated);
  const searchUnavailable = isSearchUnavailable(warnings);
  const confidence = evaluateContextConfidence({ candidates: evaluated, searchUnavailable, topOfBothRankings });
  return { confidence, evaluated, candidates, searchWarnings: warnings };
}

async function discover(ports: JudgedDiscoveryPorts, query: JudgedDiscoveryQuery, limit: number) {
  const pins = query.manualPinnedPaths ?? [];
  const result = await ports.discoverUseCase.execute({
    task: query.task,
    projectIds: [ports.projectId],
    maxCandidates: pins.length > 0 ? Number.MAX_SAFE_INTEGER : limit,
    manualPinnedPaths: query.manualPinnedPaths,
  });
  const found = pins.length > 0 ? limitKeepingPinned(result.candidates, limit) : result.candidates;
  return { found, warnings: result.warnings, topOfBothRankings: result.topOfBothRankings };
}

function enrich(ports: JudgedDiscoveryPorts, query: JudgedDiscoveryQuery, found: readonly EntryPointCandidate[]) {
  const projectIds = [ports.projectId];
  const options = { enrichTopN: query.enrichTopN ?? 5 };
  return ports.enrichUseCase.execute({ task: query.task, projectIds, candidates: found, options });
}

async function enrichReturned(
  ports: JudgedDiscoveryPorts,
  query: JudgedDiscoveryQuery,
  limit: number,
  found: readonly EntryPointCandidate[],
  evaluated: readonly EnrichedEntryPointCandidate[]
): Promise<readonly EnrichedEntryPointCandidate[]> {
  if (found.length <= limit) return evaluated;
  const returned = limitKeepingPinned(found, limit);
  const isPrefix = returned.every((c, i) => c.relativePath === found[i]?.relativePath);
  // A pinned file moved up: enrich again so that it is treated by its returned position.
  return isPrefix ? evaluated.slice(0, returned.length) : enrich(ports, query, returned);
}
