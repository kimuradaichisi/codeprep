/*
 * Copyright 2026 CodePrep Contributors
 */

export const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `$` is an end anchor in a pattern and is not a word character, so `\b` does not bound a name that
// has it. Only such names are treated differently: other names keep the pattern they always had.
const hasDollar = (name: string): boolean => name.includes('$');

/** Ends a name inside a RegExp, after the name itself. */
export const nameEnd = (name: string): string =>
  hasDollar(name) ? `${escapeRegExp(name)}(?![\\w$])` : `${name}\\b`;

/** The name as a whole word, for a RegExp. */
export const wholeName = (name: string): string =>
  hasDollar(name) ? `(?<![\\w$])${nameEnd(name)}` : `\\b${name}\\b`;

/** The name as a whole word, for ripgrep, which has no lookaround. */
export const searchName = (name: string): string =>
  hasDollar(name) ? `(^|[^\\w$])${escapeRegExp(name)}([^\\w$]|$)` : `\\b${name}\\b`;
