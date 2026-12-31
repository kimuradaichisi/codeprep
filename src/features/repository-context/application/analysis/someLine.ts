/*
 * Copyright 2026 CodePrep Contributors
 */

/** `content.split('\n').some(predicate)` without holding every line at once, for very large files. */
export function someLine(content: string, predicate: (line: string) => boolean): boolean {
  let start = 0;
  let end = content.indexOf('\n');
  while (end >= 0) {
    if (predicate(content.slice(start, end))) return true;
    start = end + 1;
    end = content.indexOf('\n', start);
  }
  return predicate(content.slice(start));
}
