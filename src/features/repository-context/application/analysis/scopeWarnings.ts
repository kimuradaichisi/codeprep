/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RawRelationCandidate } from './CandidateAggregator';
import type { ImpactTarget } from './methodImpact';

const CODE = 'ANALYSIS_SCOPE_LIMITED';
const BY_NAME = ' Method references are matched by name, so files that use a same-named method of another class may be included.';

const REMEDY = 'Run impact on the declaring file or on the functions in it that use the symbol.';
const REMEDY_WITH_FILES = 'Run impact on those files, on the declaring file, or on the functions in them that use the symbol.';

function describeScope(files: number, exact: boolean): string {
  const covered = 'Symbol impact covers direct references from other files only';
  if (files > 0) {
    const count = exact ? `${files}` : `at least ${files}`;
    return `${covered}; uses inside the declaring file and dependents of the ${count} referencing files were not searched. ${REMEDY_WITH_FILES}`;
  }
  // An incomplete search cannot tell that there is no reference.
  const found = exact ? 'and none were found' : 'and the search for them was incomplete';
  return `${covered}, ${found}; uses inside the declaring file and their dependents were not searched. ${REMEDY}`;
}

/**
 * Warns that the impact of a symbol stops at its direct references from other files.
 * `exact` is false when a search failed, so that the count is only a lower bound.
 */
export function symbolScopeWarnings(
  target: ImpactTarget,
  references: readonly RawRelationCandidate[],
  exact: boolean
): readonly string[] {
  if (target.reported.targetType !== 'symbol') return [];
  const files = new Set(references.filter((r) => r.role !== 'DOC').map((r) => r.path)).size;
  return [`${CODE}: ${describeScope(files, exact)}${target.method ? BY_NAME : ''}`];
}
