// src/features/repository-context/domain/ContextConfidenceEvaluator.ts
import type { EnrichedEntryPointCandidate } from './CandidateEvidence';
import type { ContextConfidence, ContextConfidenceLevel, ContextConfidenceReason } from './ContextConfidence';
import { createContextConfidence, JUDGED_CANDIDATES } from './ContextConfidence';

export type ConfidenceInput = Readonly<{
  candidates: readonly EnrichedEntryPointCandidate[];
  /** True when text search could not run at all, so the candidates cannot be trusted. */
  searchUnavailable?: boolean;
  /** Files near the top of both rankings, as `projectId:relativePath`. */
  topOfBothRankings?: readonly string[];
}>;

type ExtractedFeatures = Readonly<{
  count: number;
  top1Score: number;
  scoreGap: number;
  top1Support: number;
  hasExact: boolean;
  hasSymbol: boolean;
  semanticOnly: boolean;
  dirSpread: number;
}>;

function getSpread(candidates: readonly EnrichedEntryPointCandidate[]): number {
  const dirs = new Set(candidates.slice(0, 3).map((c) => c.candidate.relativePath.split('/')[0]));
  return dirs.size;
}

// The list is not in the order of `score`, so the rival is the best score of ranks 2 to 10, not the second entry.
function rivalScore(candidates: readonly EnrichedEntryPointCandidate[]): number {
  return Math.max(0, ...candidates.slice(1, JUDGED_CANDIDATES).map((c) => c.candidate.score));
}

function extractFeatures(candidates: readonly EnrichedEntryPointCandidate[]): ExtractedFeatures {
  const [top1] = candidates;
  const reasons = top1?.candidate.reasons ?? [];
  return {
    count: candidates.length,
    top1Score: top1?.candidate.score ?? 0,
    scoreGap: (top1?.candidate.score ?? 0) - rivalScore(candidates),
    top1Support: top1?.supportScore ?? 0,
    hasExact: reasons.includes('exactFilenameMatch') || reasons.includes('filenameMatch'),
    hasSymbol: reasons.includes('symbolLikeMatch'),
    semanticOnly: reasons.length === 1 && reasons[0] === 'semanticMatch',
    dirSpread: getSpread(candidates),
  };
}

// Close scores alone do not lower the confidence when both rankings put the first file near the top.
function hasCloseRival(f: ExtractedFeatures, input: ConfidenceInput): boolean {
  const first = input.candidates[0]?.candidate;
  const agreed = input.topOfBothRankings?.includes(`${first?.projectId}:${first?.relativePath}`) ?? false;
  return f.count > 1 && f.scoreGap < 8 && !agreed;
}

function evaluateLow(f: ExtractedFeatures, input: ConfidenceInput): { isLow: boolean; reasons: ContextConfidenceReason[] } {
  const reasons: ContextConfidenceReason[] = [];
  if (f.count === 0) return { isLow: true, reasons: ['weakStructuralSupport', 'distributedCandidates'] };
  if (f.semanticOnly) reasons.push('semanticOnly');
  if (hasCloseRival(f, input)) reasons.push('closeCandidateScores');
  if (f.dirSpread >= 3) reasons.push('distributedCandidates');
  if (f.top1Support < 15) reasons.push('weakStructuralSupport');
  return { isLow: reasons.length > 0, reasons };
}

function evaluateHigh(f: ExtractedFeatures): { isHigh: boolean; reasons: ContextConfidenceReason[] } {
  if (f.count === 0 || f.top1Score < 80 || f.scoreGap < 20 || f.top1Support < 25 || f.dirSpread > 1) {
    return { isHigh: false, reasons: [] };
  }
  const reasons: ContextConfidenceReason[] = ['largeScoreGap', 'strongStructuralSupport'];
  if (f.hasExact) reasons.push('strongExactMatch');
  if (f.hasSymbol) reasons.push('strongSymbolMatch');
  const isHigh = f.hasExact || f.hasSymbol;
  return { isHigh, reasons: isHigh ? reasons : [] };
}

function calculateScore(level: ContextConfidenceLevel, f: ExtractedFeatures): number {
  if (level === 'high') return Math.min(95, 80 + Math.round(f.scoreGap * 0.3) + Math.round(f.top1Support * 0.2));
  if (level === 'low') return Math.max(10, Math.min(44, Math.round(f.top1Score * 0.4)));
  return Math.min(74, Math.max(45, Math.round(f.top1Score * 0.5) + Math.round(f.top1Support * 0.3)));
}

const UNAVAILABLE_SCORE = 10;

export function evaluateContextConfidence(input: ConfidenceInput): ContextConfidence {
  const f = extractFeatures(input.candidates);
  const low = evaluateLow(f, input);
  if (input.searchUnavailable) {
    return createContextConfidence('low', UNAVAILABLE_SCORE, [...low.reasons, 'searchUnavailable']);
  }
  if (low.isLow) {
    return createContextConfidence('low', calculateScore('low', f), low.reasons);
  }
  const high = evaluateHigh(f);
  if (high.isHigh) {
    return createContextConfidence('high', calculateScore('high', f), high.reasons);
  }
  return createContextConfidence('medium', calculateScore('medium', f), ['strongStructuralSupport']);
}
