/*
 * Copyright 2026 CodePrep Contributors
 */
import { compareByProximity } from './pathProximity';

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
export const REFERENCE_LIMIT = 30;

export function scoreForRelationType(relationType: string): number {
  return RELATION_SCORES[relationType] ?? OTHER_RELATION_SCORE;
}

type Priority = Readonly<{ score: number; path: string }>;

export function incomingPriority(relation: Readonly<{ relationType: string; sourcePath: string }>): Priority {
  return { score: scoreForRelationType(relation.relationType), path: relation.sourcePath };
}

/** Stronger relations first; equal scores are ordered by nearness to the analyzed file. */
export function orderByPriority<T>(
  items: readonly T[],
  priorityOf: (item: T) => Priority,
  targetPath: string
): T[] {
  const nearer = compareByProximity(targetPath);
  return items
    .map((item) => ({ item, ...priorityOf(item) }))
    .sort((a, b) => b.score - a.score || nearer(a.path, b.path))
    .map((ranked) => ranked.item);
}

/** Keeps every entry of the `max` nearest files, for relations that all have the same score. */
export function takeNearestFiles<T extends Readonly<{ path: string }>>(
  items: readonly T[],
  targetPath: string,
  max: number
): T[] {
  const nearest = [...new Set(items.map((item) => item.path))].sort(compareByProximity(targetPath));
  const kept = new Set(nearest.slice(0, max));
  return items.filter((item) => kept.has(item.path));
}
