/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RawRelationCandidate } from './CandidateAggregator';
import type { ImpactTarget } from './methodImpact';

const CODE = 'ANALYSIS_SCOPE_LIMITED';
const BY_NAME = ' Method references are matched by name, so files that use a same-named method of another class may be included.';

/**
 * Warns that the impact of a symbol stops at its direct references.
 * `exact` is false when a search failed, so that the count is only a lower bound.
 */
export function symbolScopeWarnings(
  target: ImpactTarget,
  references: readonly RawRelationCandidate[],
  exact: boolean
): readonly string[] {
  if (target.reported.targetType !== 'symbol') return [];
  const files = new Set(references.filter((r) => r.role !== 'DOC').map((r) => r.path)).size;
  if (files === 0 && !target.method) return [];
  const count = exact ? `${files}` : `at least ${files}`;
  const scope = `Symbol impact covers direct references only; dependents of the ${count} referencing files were not searched.`;
  const remedy = 'Run impact on those files or on the functions in them that use the symbol.';
  return [`${CODE}: ${scope} ${remedy}${target.method ? BY_NAME : ''}`];
}
