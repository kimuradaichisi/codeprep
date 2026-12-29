/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CanonicalCandidateDto } from '../contract/CanonicalResultModel';

/**
 * Cuts ranked candidates to `limit`, reserving half for dependencies and half for referencing files.
 * Slots that one side cannot fill go to the other; an odd slot goes to the side of the top candidate.
 */
export function selectWithDirectionSlots(
  ranked: readonly CanonicalCandidateDto[],
  dependencyPaths: ReadonlySet<string>,
  limit: number
): CanonicalCandidateDto[] {
  const isDependency = (c: CanonicalCandidateDto): boolean => dependencyPaths.has(c.path ?? '');
  const dependencies = ranked.filter(isDependency);
  const referencing = ranked.filter((c) => !isDependency(c));
  const extra = ranked[0] && isDependency(ranked[0]) ? limit % 2 : 0;
  const share = Math.floor(limit / 2) + extra;
  const taken = Math.min(dependencies.length, Math.max(share, limit - referencing.length));
  const kept = new Set([...dependencies.slice(0, taken), ...referencing.slice(0, limit - taken)]);
  return ranked.filter((c) => kept.has(c)).map((c, i) => ({ ...c, rank: i + 1 }));
}
