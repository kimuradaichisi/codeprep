/*
 * Copyright 2026 CodePrep Contributors
 */
import * as path from 'path';
import { toPosixPath } from '../../../shared/path/pathNormalization';

const TYPESCRIPT_FILE = /\.(ts|tsx|mts|cts)$/i;
const DIRECTORY_SPECIFIER = /(^|\/)\.\.?$|\/$/;
const TYPESCRIPT_EXTENSIONS = ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.json'];
const DEFAULT_EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx', '.json'];

/** Source files that an output extension in a specifier may stand for. */
const SOURCE_EXTENSIONS: ReadonlyMap<string, readonly string[]> = new Map([
  ['.js', ['.ts', '.tsx', '.d.ts']],
  ['.jsx', ['.tsx']],
  ['.mjs', ['.mts', '.d.mts']],
  ['.cjs', ['.cts', '.d.cts']],
]);

/**
 * Resolves relative import specifiers against the repository file list.
 * Returns only listed files, as listed: no duplicates, never the importing file itself.
 */
export function resolveImportPaths(
  fromFile: string,
  specifiers: readonly string[],
  files: readonly string[]
): string[] {
  const listed = new Map(files.map((file) => [toPosixPath(file), file]));
  const from = findListedKey(toPosixPath(fromFile), listed);
  const resolved = specifiers.flatMap((specifier) => resolveOne(from, specifier, listed) ?? []);
  return [...new Set(resolved)].filter((file) => file !== listed.get(from));
}

/** The caller may write the importing file in another letter case than the file list does. */
const findListedKey = (file: string, listed: ReadonlyMap<string, string>): string => {
  if (listed.has(file)) return file;
  const lower = file.toLowerCase();
  return [...listed.keys()].find((key) => key.toLowerCase() === lower) ?? file;
};

const resolveOne = (
  from: string,
  specifier: string,
  listed: ReadonlyMap<string, string>
): string | undefined => {
  const base = toRepositoryBase(from, specifier);
  if (base === undefined) return undefined;
  const found = candidatePaths(from, specifier, base).find((candidate) => listed.has(candidate));
  return found === undefined ? undefined : listed.get(found);
};

/** Undefined when the specifier points outside the repository. */
const toRepositoryBase = (from: string, specifier: string): string | undefined => {
  const joined = path.posix.join(path.posix.dirname(from), specifier).replace(/\/$/, '');
  if (joined === '..' || joined.startsWith('../')) return undefined;
  return joined === '.' ? '' : joined;
};

/** In the order a compiler or bundler would try them: the file first, then the directory index. */
const candidatePaths = (from: string, specifier: string, base: string): readonly string[] => {
  const isTypeScript = TYPESCRIPT_FILE.test(from);
  const extensions = isTypeScript ? TYPESCRIPT_EXTENSIONS : DEFAULT_EXTENSIONS;
  const index = extensions.map((extension) => path.posix.join(base, `index${extension}`));
  if (DIRECTORY_SPECIFIER.test(specifier)) return index;
  const appended = extensions.map((extension) => `${base}${extension}`);
  return [...filePaths(base, isTypeScript), ...appended, ...index];
};

/** The path as written and its source files. TypeScript prefers the source over the output. */
const filePaths = (base: string, isTypeScript: boolean): readonly string[] => {
  const extension = path.posix.extname(base);
  const stem = base.slice(0, base.length - extension.length);
  const sources = (SOURCE_EXTENSIONS.get(extension) ?? []).map((source) => `${stem}${source}`);
  return isTypeScript ? [...sources, base] : [base, ...sources];
};
