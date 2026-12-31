/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CandidateEvidence, CandidateEvidenceKind, EnrichedEntryPointCandidate } from '../../domain/discovery/CandidateEvidence';
import { toCanonicalCandidates } from './canonicalResultMapper';
import type { CanonicalCandidateDto } from './CanonicalResultModel';

const EVIDENCE_PER_CANDIDATE = 5;

/** Smaller is kept first; kinds not listed come after these. */
const KEEP_ORDER: Partial<Record<CandidateEvidenceKind, number>> = { relatedTest: 0, dependency: 1, gitCoChange: 2 };

const keepOrder = (evidence: CandidateEvidence): number => KEEP_ORDER[evidence.kind] ?? 3;

const commitCount = (evidence: CandidateEvidence): number => (evidence.kind === 'gitCoChange' ? evidence.score ?? 0 : 0);

/** Chooses which evidence to keep, and returns it in the order it already had. */
function limitEvidence(evidence: readonly CandidateEvidence[]): readonly CandidateEvidence[] {
  if (evidence.length <= EVIDENCE_PER_CANDIDATE) return evidence;
  const preferred = [...evidence].sort((a, b) => keepOrder(a) - keepOrder(b) || commitCount(b) - commitCount(a));
  const kept = new Set(preferred.slice(0, EVIDENCE_PER_CANDIDATE));
  return evidence.filter((item) => kept.has(item));
}

function evidenceWarnings(leftOut: number, candidates: number): readonly string[] {
  if (leftOut === 0) return [];
  return [
    `RESULTS_TRUNCATED: Evidence is limited to ${EVIDENCE_PER_CANDIDATE} items per candidate (left out: ${leftOut}; candidates affected: ${candidates}). Run related or inspect on a candidate to see its dependencies and tests.`,
  ];
}

export type PreparedCandidates = Readonly<{
  candidates: readonly CanonicalCandidateDto[];
  warnings: readonly string[];
}>;

/** The candidates of `context prepare`, shared by CLI and MCP. Ranking and the context pack are already decided. */
export function toPreparedCandidates(
  enriched: readonly EnrichedEntryPointCandidate[],
  workspaceRoot?: string
): PreparedCandidates {
  const limited = enriched.map((item) => ({ ...item, evidence: limitEvidence(item.evidence) }));
  const cuts = enriched.map((item, i) => item.evidence.length - limited[i].evidence.length).filter((cut) => cut > 0);
  const leftOut = cuts.reduce((sum, cut) => sum + cut, 0);
  return { candidates: toCanonicalCandidates(limited, workspaceRoot), warnings: evidenceWarnings(leftOut, cuts.length) };
}
