/*
 * Copyright 2026 CodePrep Contributors
 */
import { nameEnd } from './namePattern';

const VARIABLES = /^(?:export\s+(?:default\s+)?(?:declare\s+)?)?(?:const|let|var)\s+/;

// Strings, comments and regular expressions: a comma or a name inside them declares nothing. The last
// part drops the rest of a line on which a string does not end.
const OPAQUE = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/.*$|\/\*.*$|(?<=[=(,:!&|?[{;]\s*)\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/|["'`].*$/g;

// A longer line is generated or bundled code: the patterns here would overflow their stack on a long
// string, and slow down with the square of a long run of spaces.
const MAX_LINE_LENGTH = 10_000;

type Depth = { brackets: number; angles: number };

// A `<` right after a name opens type arguments, whose commas separate no variables.
function count(depth: Depth, text: string, i: number): void {
  const char = text[i]!;
  if ('([{'.includes(char)) depth.brackets += 1;
  if (')]}'.includes(char)) depth.brackets -= 1;
  if (char === '<' && /[\w$]/.test(text[i - 1] ?? '') && !/[\s=<]/.test(text[i + 1] ?? '')) depth.angles += 1;
  if (char === '>' && text[i - 1] !== '=' && depth.angles > 0) depth.angles -= 1;
}

const ends = (depth: Depth, char: string): boolean => depth.brackets < 0 || (depth.brackets === 0 && char === ';');

/** The parts of a statement that follow a comma between its variables. */
function laterParts(text: string): readonly string[] {
  const depth: Depth = { brackets: 0, angles: 0 };
  const commas: number[] = [];
  let end = 0;
  for (; end < text.length && !ends(depth, text[end]!); end += 1) {
    count(depth, text, end);
    if (text[end] === ',' && depth.brackets === 0 && depth.angles === 0) commas.push(end);
  }
  return commas.map((comma, i) => text.slice(comma + 1, commas[i + 1] ?? end));
}

/** Whether the line declares `target` as the second or a later variable of one statement. */
export function laterDeclaratorMatcher(target: string): (line: string) => boolean {
  const named = new RegExp(`^\\s*${nameEnd(target)}\\s*(?:!?\\s*(?::|=(?![=>]))|$)`);
  return (line) => {
    const start = line.length > MAX_LINE_LENGTH ? null : VARIABLES.exec(line);
    if (!start) return false;
    return laterParts(line.slice(start[0].length).replace(OPAQUE, '""')).some((part) => named.test(part));
  };
}
