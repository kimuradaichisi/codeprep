export type FileRef = Readonly<{ projectId: string; relativePath: string }>;

export type AmbiguousReference = Readonly<{ reference: string; options: readonly FileRef[] }>;

export type PathMatchResult = Readonly<{
  matched: readonly FileRef[];
  ambiguous: readonly AmbiguousReference[];
  unmatched: readonly string[];
}>;

const PATH_TOKEN = /[\p{L}\p{N}_.\-@/\\:~]*[\p{L}\p{N}_\-@]+\.[A-Za-z][A-Za-z0-9]{0,9}/gu;
const NON_ASCII = /[^\p{ASCII}]/u;

export const normalizeReference = (value: string): string =>
  value.replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^(\.\/)+/, '').toLowerCase();

export const extractPathReferences = (text: string): readonly string[] => {
  const tokens = text.match(PATH_TOKEN) ?? [];
  return [...new Set(tokens.map(normalizeReference))].filter(token => token.length > 0);
};

export const matchPathReferences = (
  references: readonly string[],
  files: readonly FileRef[],
): PathMatchResult => {
  const indexed = files.map(file => ({ file, path: normalizeReference(file.relativePath) }));
  const matched = new Map<string, FileRef>();
  const ambiguous: AmbiguousReference[] = [];
  const unmatched: string[] = [];
  for (const reference of references.map(normalizeReference)) {
    const options = resolveReference(reference, indexed);
    if (options.length === 1) matched.set(fileKey(options[0]), options[0]);
    else if (options.length > 1) ambiguous.push({ reference, options });
    else unmatched.push(reference);
  }
  return { matched: [...matched.values()], ambiguous, unmatched };
};

type IndexedFile = Readonly<{ file: FileRef; path: string }>;

const resolveReference = (reference: string, files: readonly IndexedFile[]): readonly FileRef[] => {
  const containing = files.filter(item => endsAtBoundary(reference, item.path));
  if (containing.length > 0) return longestPaths(containing);
  return files.filter(item => item.path.endsWith(`/${reference}`)).map(item => item.file);
};

const endsAtBoundary = (reference: string, path: string): boolean => {
  if (!reference.endsWith(path)) return false;
  const before = reference.charAt(reference.length - path.length - 1);
  return before === '' || before === '/' || NON_ASCII.test(before);
};

const longestPaths = (files: readonly IndexedFile[]): readonly FileRef[] => {
  const longest = Math.max(...files.map(item => item.path.length));
  return files.filter(item => item.path.length === longest).map(item => item.file);
};

const fileKey = (file: FileRef): string => `${file.projectId}:${file.relativePath}`;
