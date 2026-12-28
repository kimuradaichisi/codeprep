/*
 * Copyright 2026 CodePrep Contributors
 */
import { compareStringCodePoint } from './analysisOrdering';

const RELATION_SCORES: Readonly<Record<string, number>> = {
  calls: 95,
  tests: 90,
  reexports: 85,
  imports: 80,
  'depends-on': 80,
  'unresolved-reference': 40,
  mentions: 20,
};

const OTHER_RELATION_SCORE = 60;

/** How many referencing files one analysis keeps. */
const REFERENCE_LIMIT = 30;

export function scoreForRelationType(relationType: string): number {
  return RELATION_SCORES[relationType] ?? OTHER_RELATION_SCORE;
}

type Priority = Readonly<{ score: number; path: string }>;

export function incomingPriority(relation: Readonly<{ relationType: string; sourcePath: string }>): Priority {
  return { score: scoreForRelationType(relation.relationType), path: relation.sourcePath };
}

/** Cuts to the reference limit after ordering: stronger relations first, then by path. */
export function takeStrongestReferences<T>(
  items: readonly T[],
  priorityOf: (item: T) => Priority
): T[] {
  return items
    .map((item) => ({ item, ...priorityOf(item) }))
    .sort((a, b) => b.score - a.score || compareStringCodePoint(a.path, b.path))
    .slice(0, REFERENCE_LIMIT)
    .map((ranked) => ranked.item);
}
