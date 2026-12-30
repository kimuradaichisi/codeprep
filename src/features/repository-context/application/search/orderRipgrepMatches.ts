/*
 * Copyright 2026 CodePrep Contributors
 */
import { compareStringCodePoint } from '../analysis/analysisOrdering';
import type { RipgrepPort } from '../ports';

/** ripgrep searches in parallel, so the order in which it reports files changes from run to run. */
export const sortMatchesByPath = <T extends Readonly<{ relativePath: string }>>(
  matches: readonly T[]
): readonly T[] => [...matches].sort((a, b) => compareStringCodePoint(a.relativePath, b.relativePath));

/** Makes results independent of the order in which the wrapped port finds files. */
export const withOrderedMatches = (inner: RipgrepPort): RipgrepPort => ({
  search: async (project, query, contextLines, output) => {
    const result = await inner.search(project, query, contextLines, output);
    return { ...result, matches: sortMatchesByPath(result.matches) };
  },
});
