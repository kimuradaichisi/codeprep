/*
 * Copyright 2026 CodePrep Contributors
 */
import { laterDeclaratorMatcher } from './laterDeclarators';
import { nameEnd } from './namePattern';

export type DeclarationLine = Readonly<{ line: number; score: number }>;

type Excerpt = Readonly<{ startLine: number; content: string }>;

const EXPORTED = 'export\\s+(?:default\\s+)?(?:declare\\s+)?(?:async\\s+)?';
const EXPORTED_KINDS = '(?:function\\*?|(?:abstract\\s+)?class|interface|type|const|let|var|enum|namespace)';
const LOCAL_KINDS = '(?:async\\s+)?(?:function\\*?|(?:abstract\\s+)?class|interface|type|const|let|var|enum|namespace|def|fn)';

// Below every other standing: a declaration that was found before stays the one that is chosen.
const LATER_EXPORTED = 30;
const LATER_LOCAL = 20;

function scorer(target: string, isTest: boolean): (line: string) => number {
  const exported = new RegExp(`^${EXPORTED}${EXPORTED_KINDS}\\s+${nameEnd(target)}`);
  const local = new RegExp(`^${LOCAL_KINDS}\\s+${nameEnd(target)}`);
  const later = laterDeclaratorMatcher(target);
  const laterScore = (line: string): number => {
    if (!later(line)) return 0;
    return laterStanding(line.startsWith('export'), isTest);
  };
  return (line) => {
    // A comment inside the line, such as `export /*@__NO_SIDE_EFFECTS__*/ function`, is not part of it.
    const trimmed = line.replace(/\/\*.*?\*\//g, ' ').trim();
    if (exported.test(trimmed)) return isTest ? 50 : 100;
    if (local.test(trimmed)) return isTest ? 40 : 80;
    return laterScore(trimmed);
  };
}

// Between declarations of equal standing, the one that opens its excerpt is chosen: it is the one
// that was found when only that line was read, and a later line must not make the name ambiguous.
const OPENING_BONUS = 1;

/** The standing of a variable that follows another in its statement. */
export const laterStanding = (exported: boolean, isTest: boolean): number =>
  (exported ? LATER_EXPORTED : LATER_LOCAL) / (isTest ? 2 : 1);

/** The lines that declare `target`. Consecutive matching lines come as one excerpt, so each is read. */
export function findDeclarationLines(
  excerpts: readonly Excerpt[],
  target: string,
  isTest: boolean
): readonly DeclarationLine[] {
  const score = scorer(target, isTest);
  return excerpts.flatMap((excerpt) => excerpt.content.split('\n')
    .map((content, i) => ({ line: excerpt.startLine + i, score: score(content), bonus: i === 0 ? OPENING_BONUS : 0 }))
    .filter((found) => found.score > 0)
    .map((found) => ({ line: found.line, score: found.score + found.bonus })));
}
