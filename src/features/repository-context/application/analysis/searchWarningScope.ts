/*
 * Copyright 2026 CodePrep Contributors
 */
import { toPublicWarnings } from '../contract/searchWarnings';
import { withOrderedMatches } from '../search/orderRipgrepMatches';
import { RipgrepWarningCollector } from '../search/RipgrepWarningCollector';
import type { RepositoryAnalysisPorts } from './analysisPorts';

export type SearchWarningScope = Readonly<{
  ports: RepositoryAnalysisPorts;
  warnings(): readonly string[];
}>;

/** Returns ports whose searches are ordered by path and report their warnings to this execution only. */
export function createSearchWarningScope(ports: RepositoryAnalysisPorts): SearchWarningScope {
  const collector = ports.ripgrep ? new RipgrepWarningCollector(ports.ripgrep) : undefined;
  return Object.freeze({
    ports: { ...ports, ripgrep: collector && withOrderedMatches(collector) },
    warnings: () => toPublicWarnings(collector?.warnings() ?? []),
  });
}
