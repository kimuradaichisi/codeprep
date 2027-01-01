/*
 * Copyright 2026 CodePrep Contributors
 */
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import type { RepositoryAnalysisPorts } from './analysisPorts';
import { isScriptPath } from './namePattern';
import type { SymbolIdentity } from './SymbolChainResolver';
import { entryPointsFor, type WorkspacePackageDto } from './WorkspacePackageResolver';

/** A file with `export * from`, and what it re-exports that way. It need not have the name anywhere. */
export type Barrel = Readonly<{ path: string; specifiers: readonly string[] }>;

// `export * as ns from` gives the names a new owner, so it is not followed.
const STAR_LINE = '^\\s*export\\s+(type\\s+)?\\*\\s*(from\\b|$)';
const STAR_STATEMENT = /^export \* from '([^']+)';$/;

async function readBarrel(ports: RepositoryAnalysisPorts, path: string): Promise<Barrel> {
  const statements = (await ports.moduleStatements?.read(ports.project, path)) ?? [];
  return { path, specifiers: statements.flatMap((s) => STAR_STATEMENT.exec(s.content)?.[1] ?? []) };
}

/** Every wrapper file of the project, searched for once in an investigation. */
export async function findBarrels(ports: RepositoryAnalysisPorts): Promise<readonly Barrel[]> {
  if (!ports.ripgrep || !ports.moduleStatements) return [];
  try {
    const result = await ports.ripgrep.search(ports.project, STAR_LINE, 0);
    const paths = result.matches.map((m) => toRepositoryRelativePosixPath(m.relativePath, ports.project.rootPath));
    return await Promise.all(paths.filter(isScriptPath).sort().map((path) => readBarrel(ports, path)));
  } catch {
    return [];
  }
}

function resolveRelative(specifier: string, fromFile: string): string {
  const stack = fromFile.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') stack.pop();
    else if (part !== '.' && part !== '') stack.push(part);
  }
  return stack.join('/');
}

const stem = (path: string): string => path.replace(/\.(d\.)?[cm]?[jt]sx?$/i, '');

const isPackage = (specifier: string, packages: readonly WorkspacePackageDto[]): boolean =>
  packages.some((p) => specifier === p.name || specifier.startsWith(`${p.name}/`));

// A path written from a base folder, such as `src/a` with `baseUrl`. It needs a `/`, so that a
// dependency such as `zod` is not taken for a file of that name, and it matches whole folders only.
// The base folder is one that holds the importing file, so that one package's `src` is not another's.
function fromBaseFolder(specifier: string, fromFile: string, target: string): boolean {
  if (!specifier.includes('/')) return false;
  return [specifier, `${specifier}/index`].some((path) => {
    if (stem(target) === path) return true;
    return stem(target).endsWith(`/${path}`) && fromFile.startsWith(stem(target).slice(0, -path.length));
  });
}

// Stricter than for a line that names the symbol: a folder is its index file, not every file in it.
function reaches(specifier: string, fromFile: string, target: string, packages: readonly WorkspacePackageDto[]): boolean {
  if (!specifier.startsWith('.')) {
    // A package of the repository wins over a folder that happens to have its name.
    return isPackage(specifier, packages)
      ? entryPointsFor(specifier, packages).includes(target)
      : fromBaseFolder(specifier, fromFile, target);
  }
  const resolved = stem(resolveRelative(specifier, fromFile));
  const index = resolved ? `${resolved}/index` : 'index';
  return stem(target) === resolved || stem(target) === index;
}

/**
 * Whether a wrapper exports something else under the name, which hides the one an `export *` would
 * bring. Passing on the same name from a file on the way to the target is not something else.
 */
export async function shadows(
  ports: RepositoryAnalysisPorts, path: string, name: string,
  targets: readonly string[], packages: readonly WorkspacePackageDto[] = []
): Promise<boolean> {
  const origin = await ports.moduleStatements?.ownExport(ports.project, path, name);
  if (!origin) return false;
  const from = origin.name === name ? origin.from : undefined;
  return !(from && targets.some((target) => reaches(from, path, target, packages)));
}

/** The wrappers that pass the symbol on with `export *`. */
export async function starParents(
  symbol: SymbolIdentity,
  barrels: readonly Barrel[],
  ports: RepositoryAnalysisPorts,
  packages: readonly WorkspacePackageDto[] = []
): Promise<readonly string[]> {
  if (symbol.name === 'default') return [];
  const passing = barrels.filter(
    (b) => b.path !== symbol.file && b.specifiers.some((s) => reaches(s, b.path, symbol.file, packages)));
  const targets = [symbol.file, ...barrels.map((b) => b.path)];
  const hidden = await Promise.all(passing.map((b) => shadows(ports, b.path, symbol.name, targets, packages)));
  return passing.filter((_, i) => !hidden[i]).map((b) => b.path);
}

/** Names the wrappers a reference came through, for the relations that carry one line of evidence. */
export function routeNote(identity: SymbolIdentity | undefined): string {
  const path = identity?.starPath;
  return path ? ` through export * in ${path.join(', ')}` : '';
}
