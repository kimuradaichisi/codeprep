import { mergeSourceLines, type SourceLine } from '../../domain/SourceExcerpt';
import type { RipgrepMatch } from '../../application/ports';
import { sortMatchesByPath } from '../../application/search/orderRipgrepMatches';
import { toPosixPath } from '../../../../shared/path/pathNormalization';

type ParsedLine = Readonly<{
  relativePath: string;
  sourceLine?: SourceLine;
}>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const getTextPath = (path: unknown): string | undefined =>
  isRecord(path) && typeof path.text === 'string' ? path.text : undefined;

const getTextContent = (lines: unknown): string | undefined =>
  isRecord(lines) && typeof lines.text === 'string' ? lines.text : undefined;

// ripgrep reports paths with the OS separator, while file listings use "/". Converted on Windows only:
// on POSIX "\" is a legal character in a file name.
const toListingPath = (path: string, platform: NodeJS.Platform): string =>
  platform === 'win32' ? toPosixPath(path) : path;

const parseJsonLine = (value: unknown): readonly ParsedLine[] => {
  if (!isRecord(value)) return [];
  const type = value.type;
  if (type !== 'match' && type !== 'context') return [];
  const data = value.data;
  if (!isRecord(data)) return [];
  const path = getTextPath(data.path);
  if (!path) return [];
  const lineNum = data.line_number;
  const text = getTextContent(data.lines);
  const sourceLine = typeof lineNum === 'number' && typeof text === 'string'
    ? { lineNumber: lineNum, content: text }
    : undefined;
  return [{ relativePath: path, sourceLine }];
};

const parseRipgrepLine = (line: string): readonly ParsedLine[] => {
  if (!line.trim()) return [];
  try {
    return parseJsonLine(JSON.parse(line));
  } catch {
    return [];
  }
};

const groupLinesByPath = (
  lines: readonly ParsedLine[],
  platform: NodeJS.Platform,
): Map<string, readonly SourceLine[]> => {
  const map = new Map<string, SourceLine[]>();
  for (const item of lines) {
    const relativePath = toListingPath(item.relativePath, platform);
    // Appended in place: copying the list for every line takes quadratic time in a file with many matches.
    const current = map.get(relativePath) ?? [];
    if (item.sourceLine) current.push(item.sourceLine);
    map.set(relativePath, current);
  }
  return map;
};

export const parseRipgrepJson = (
  output: string,
  platform: NodeJS.Platform = process.platform,
): readonly RipgrepMatch[] => {
  const linesByPath = groupLinesByPath(output.split(/\r?\n/).flatMap(parseRipgrepLine), platform);
  const matches = Array.from(linesByPath.entries()).map(([relativePath, lines]) => ({
    relativePath,
    excerpts: mergeSourceLines(lines),
  }));
  return sortMatchesByPath(matches);
};


/** Output of `rg --files-with-matches --null`: one path after another, each ended by NUL. */
export const parseRipgrepFiles = (
  output: string,
  platform: NodeJS.Platform = process.platform,
): readonly RipgrepMatch[] => sortMatchesByPath(
  output.split('\0').filter(Boolean).map((path) => ({ relativePath: toListingPath(path, platform) })),
);
