import { JUDGED_CANDIDATES, type AdaptivePackMode, type ContextConfidence } from './ContextConfidence';
import type { EnrichedEntryPointCandidate } from './CandidateEvidence';

export type AutoPackDecisionKind = 'AUTO_FAST_PACK' | 'MANUAL_SELECTION_REQUIRED';

export type AutoPackDecision = Readonly<{
  decision: AutoPackDecisionKind;
  requiresSelection: boolean;
  strategy: AdaptivePackMode;
  autoSelectedEntryPoints: readonly string[];
}>;

function resolveStrategy(level: ContextConfidence['level']): AdaptivePackMode {
  if (level === 'high') return 'fast';
  if (level === 'medium') return 'standard';
  return 'expanded';
}

function selectAutoEntryPoints(candidates: readonly EnrichedEntryPointCandidate[]): readonly string[] {
  if (candidates.length === 0) return [];
  const topScore = candidates[0].candidate.score;
  return candidates
    .slice(0, JUDGED_CANDIDATES)
    .filter((c) => c.candidate.score >= topScore - 5)
    .slice(0, 2)
    .map((c) => c.candidate.relativePath);
}

function createDecision(
  decision: AutoPackDecisionKind, requiresSelection: boolean,
  strategy: AdaptivePackMode, autoSelectedEntryPoints: readonly string[]
): AutoPackDecision {
  return Object.freeze({ decision, requiresSelection, strategy, autoSelectedEntryPoints });
}

export function resolveAutoPackDecision(
  confidence: ContextConfidence,
  candidates: readonly EnrichedEntryPointCandidate[]
): AutoPackDecision {
  if (confidence.level === 'high' && candidates.length > 0) {
    return createDecision('AUTO_FAST_PACK', false, 'fast', selectAutoEntryPoints(candidates));
  }
  return createDecision('MANUAL_SELECTION_REQUIRED', true, resolveStrategy(confidence.level), Object.freeze([]));
}

/**
 * Decides on the `evaluated` candidates when only `returned` is shown to the caller.
 * A file that is not shown is never packed: the caller has to select instead.
 */
export function resolveAutoPackDecisionWithin(
  confidence: ContextConfidence,
  evaluated: readonly EnrichedEntryPointCandidate[],
  returned: readonly EnrichedEntryPointCandidate[]
): AutoPackDecision {
  const decision = resolveAutoPackDecision(confidence, evaluated);
  const shown = new Set(returned.map((c) => c.candidate.relativePath));
  const allShown = decision.autoSelectedEntryPoints.every((path) => shown.has(path));
  return allShown ? decision : resolveAutoPackDecision(confidence, []);
}
