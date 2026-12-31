/*
 * Copyright 2026 CodePrep Contributors
 */
import { wholeName } from './namePattern';

export interface ReexportLine {
  readonly exportedName: string;
  readonly specifier: string;
  readonly lineNumber: number;
}

type Excerpt = Readonly<{ startLine: number; content: string }>;
type Reexport = Readonly<{ exportedName: string; specifier: string }>;

function parseReexportLine(line: string, targetName: string): Reexport | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('export ') || !trimmed.includes('from ')) return null;
  const specifierMatch = trimmed.match(/\bfrom\s+['"]([^'"]+)['"]/);
  if (!specifierMatch?.[1]) return null;
  const specifier = specifierMatch[1];

  if (/^export\s+\*\s+from\b/.test(trimmed)) {
    return { exportedName: targetName, specifier };
  }

  const aliasRegex = new RegExp(`${wholeName(targetName)}\\s+as\\s+([A-Za-z0-9_$]+)`);
  const aliasMatch = trimmed.match(aliasRegex);
  if (aliasMatch?.[1]) {
    return { exportedName: aliasMatch[1], specifier };
  }

  const directRegex = new RegExp(wholeName(targetName));
  return directRegex.test(trimmed) ? { exportedName: targetName, specifier } : null;
}

// Consecutive matching lines come as one excerpt. The excerpt as a whole is tried first, which
// also finds a statement written over several lines, and then each of its lines.
function candidatesOf(excerpt: Excerpt): readonly Excerpt[] {
  const lines = excerpt.content.split('\n');
  return [excerpt, ...lines.map((content, i) => ({ startLine: excerpt.startLine + i, content }))];
}

/** The first re-export of `targetName` in the excerpts whose specifier is accepted. */
export function findReexportLine(
  excerpts: readonly Excerpt[],
  targetName: string,
  accepts: (specifier: string) => boolean
): ReexportLine | undefined {
  for (const candidate of excerpts.flatMap(candidatesOf)) {
    const parsed = parseReexportLine(candidate.content, targetName);
    if (parsed && accepts(parsed.specifier)) return { ...parsed, lineNumber: candidate.startLine };
  }
  return undefined;
}
