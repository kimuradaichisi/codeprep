/*
 * Copyright 2026 CodePrep Contributors
 */
import { toPublicWarnings } from '../contract/searchWarnings';
import { RipgrepWarningCollector } from '../search/RipgrepWarningCollector';
import type { RepositoryAnalysisPorts } from './analysisPorts';

export type SearchWarningScope = Readonly<{
  ports: RepositoryAnalysisPorts;
  warnings(): readonly string[];
}>;

/** Returns ports whose searches report their warnings to this execution only. */
export function createSearchWarningScope(ports: RepositoryAnalysisPorts): SearchWarningScope {
  const collector = ports.ripgrep ? new RipgrepWarningCollector(ports.ripgrep) : undefined;
  return Object.freeze({
    ports: { ...ports, ripgrep: collector },
    warnings: () => toPublicWarnings(collector?.warnings() ?? []),
  });
}
