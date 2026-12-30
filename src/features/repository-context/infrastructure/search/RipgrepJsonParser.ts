import { mergeSourceLines, type SourceLine } from '../../domain/SourceExcerpt';
import type { RipgrepMatch } from '../../application/ports';
import { sortMatchesByPath } from '../../application/search/orderRipgrepMatches';
import { toPosixPath } from '../../../../shared/path/pathNormalization';

/** Matching lines kept for one file. Without a limit, a large data file takes gigabytes of memory. */
export const MAX_MATCHES_PER_FILE = 1000;

type ParsedLine = Readonly<{
  relativePath: string;
  isMatch: boolean;
  sourceLine?: SourceLine;
}>;

type FileLines = { readonly lines: SourceLine[]; matches: number };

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
  return [{ relativePath: path, isMatch: type === 'match', sourceLine }];
};

const parseRipgrepLine = (line: string): readonly ParsedLine[] => {
  if (!line.trim()) return [];
  try {
    return parseJsonLine(JSON.parse(line));
  } catch {
    return [];
  }
};

// Appended in place: copying the list for every line takes quadratic time in a file with many matches.
// Nothing is added from the first match beyond the limit on.
const addLine = (file: FileLines, { isMatch, sourceLine }: ParsedLine): void => {
  if (isMatch) file.matches += 1;
  if (sourceLine && file.matches <= MAX_MATCHES_PER_FILE) file.lines.push(sourceLine);
};

const groupLinesByPath = (lines: readonly ParsedLine[], platform: NodeJS.Platform): Map<string, FileLines> => {
  const files = new Map<string, FileLines>();
  for (const item of lines) {
    const relativePath = toListingPath(item.relativePath, platform);
    const file = files.get(relativePath) ?? { lines: [], matches: 0 };
    addLine(file, item);
    files.set(relativePath, file);
  }
  return files;
};

const toMatch = ([relativePath, { lines, matches }]: [string, FileLines]): RipgrepMatch => ({
  relativePath,
  excerpts: mergeSourceLines(lines),
  ...(matches > MAX_MATCHES_PER_FILE ? { truncated: true as const } : {}),
});

export const parseRipgrepJson = (
  output: string,
  platform: NodeJS.Platform = process.platform,
): readonly RipgrepMatch[] => {
  const files = groupLinesByPath(output.split(/\r?\n/).flatMap(parseRipgrepLine), platform);
  return sortMatchesByPath(Array.from(files.entries(), toMatch));
};

/** Output of `rg --files-with-matches --null`: one path after another, each ended by NUL. */
export const parseRipgrepFiles = (
  output: string,
  platform: NodeJS.Platform = process.platform,
): readonly RipgrepMatch[] => sortMatchesByPath(
  output.split('\0').filter(Boolean).map((path) => ({ relativePath: toListingPath(path, platform) })),
);
