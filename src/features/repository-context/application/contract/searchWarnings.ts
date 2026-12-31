/*
 * Copyright 2026 CodePrep Contributors
 */
import type { AnalysisWarning, AnalysisWarningKind } from '../ports';

type PublicWarningSpec = Readonly<{ code: string; remedy: string }>;

const SEARCH_WARNING_SPECS: Partial<Record<AnalysisWarningKind, PublicWarningSpec>> = {
  missingRg: {
    code: 'RIPGREP_UNAVAILABLE',
    remedy: 'Text search results are incomplete. Install ripgrep, make sure `rg` is on PATH (check with `rg --version`), and retry.',
  },
  matchLimit: {
    code: 'SEARCH_LINES_TRUNCATED',
    remedy: 'Results that depend on the lines left out may be missing. Exclude large data files with .gitignore or .codeprepignore if they are not needed.',
  },
  rgFailure: {
    code: 'RIPGREP_FAILED',
    remedy: 'Some text search results may be missing. Check ripgrep with `codeprep status` and retry.',
  },
};

/** The single place where stable warning codes are attached to public results. */
export function toPublicWarning(warning: AnalysisWarning): string {
  const spec = SEARCH_WARNING_SPECS[warning.kind];
  return spec ? `${spec.code}: ${warning.message} ${spec.remedy}` : warning.message;
}

export function toPublicWarnings(warnings: readonly AnalysisWarning[]): readonly string[] {
  return Object.freeze(warnings.map(toPublicWarning));
}

export function isSearchUnavailable(warnings: readonly AnalysisWarning[]): boolean {
  return warnings.some((warning) => warning.kind === 'missingRg');
}
