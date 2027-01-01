/*
 * Copyright 2026 CodePrep Contributors
 */

export const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `$` is part of a JavaScript name but not a word character, so `\b` alone would end `order` inside
// `order$x` and `$order`. It is also an end anchor in a pattern, so a name that has it is escaped.
const hasDollar = (name: string): boolean => name.includes('$');

// Other languages and documents use `$` to refer to a name, as in a shell script's `$order`.
export const isScriptPath = (path: string): boolean => /\.[cm]?[jt]sx?$/i.test(path);

/** Ends a name inside a RegExp, after the name itself. */
export const nameEnd = (name: string): string =>
  hasDollar(name) ? `${escapeRegExp(name)}(?![\\w$])` : `${name}\\b(?!\\$)`;

/** The name as a whole word, for a RegExp. `path` is the file whose text is matched, when known. */
export const wholeName = (name: string, path?: string): string => {
  if (hasDollar(name)) return `(?<![\\w$])${nameEnd(name)}`;
  return path !== undefined && !isScriptPath(path) ? `\\b${name}\\b` : `(?<!\\$)\\b${nameEnd(name)}`;
};

/** The name as a whole word, for ripgrep, which has no lookaround. */
export const searchName = (name: string): string =>
  hasDollar(name) ? `(^|[^\\w$])${escapeRegExp(name)}([^\\w$]|$)` : `\\b${name}\\b`;

/**
 * The text that tells how a file refers to the name: the first excerpt that has it. The search also
 * returns lines that only have the name next to a `$`, and one of those may come first.
 */
export const referenceExcerpt = (excerpts: readonly Readonly<{ content: string }>[], name: string, path: string): string => {
  const whole = new RegExp(wholeName(name.replace(/\.[^.]+$/, ''), path));
  return (excerpts.find((e) => whole.test(e.content)) ?? excerpts[0])?.content ?? '';
};
