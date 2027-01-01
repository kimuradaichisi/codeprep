/*
 * Copyright 2026 CodePrep Contributors
 */
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import type { RipgrepMatch } from '../ports';
import type { ModuleStatement, RepositoryAnalysisPorts } from './analysisPorts';
import { isScriptPath, nameEnd, wholeName } from './namePattern';
import { someLine } from './someLine';
import type { SymbolIdentity } from './SymbolChainResolver';
import { entryPointsFor, type WorkspacePackageDto } from './WorkspacePackageResolver';

/** A file with `export * from`, and what it re-exports that way. It need not have the name anywhere. */
export type Barrel = Readonly<{ path: string; specifiers: readonly string[]; statements: readonly ModuleStatement[] }>;

// `export * as ns from` gives the names a new owner, so it is not followed.
const STAR_LINE = '^\\s*export\\s+(type\\s+)?\\*\\s*from\\b';
const STAR_STATEMENT = /^export \* from '([^']+)';$/;

async function readBarrel(ports: RepositoryAnalysisPorts, path: string): Promise<Barrel> {
  const statements = (await ports.moduleStatements?.read(ports.project, path)) ?? [];
  return { path, statements, specifiers: statements.flatMap((s) => STAR_STATEMENT.exec(s.content)?.[1] ?? []) };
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

// Stricter than for a line that names the symbol: a folder is its index file, not every file in it.
function reaches(specifier: string, fromFile: string, target: string, packages: readonly WorkspacePackageDto[]): boolean {
  if (!specifier.startsWith('.')) return entryPointsFor(specifier, packages).includes(target);
  const resolved = stem(resolveRelative(specifier, fromFile));
  const index = resolved ? `${resolved}/index` : 'index';
  return stem(target) === resolved || stem(target) === index;
}

const DECLARED = '(?:declare\\s+)?(?:abstract\\s+)?(?:async\\s+)?(?:function\\*?|class|const|let|var|interface|type|enum|namespace)\\s+';

/**
 * Whether a wrapper exports the name itself, which hides the one an `export *` would bring. The parsed
 * statements show a list written over several lines, and the matched lines show a declaration.
 */
export function exportsItself(match: RipgrepMatch | undefined, statements: readonly ModuleStatement[], name: string): boolean {
  const declared = new RegExp(`^\\s*export\\s+${DECLARED}${nameEnd(name)}`);
  const listed = new RegExp(`^\\s*export\\s+(?:type\\s+)?\\{[^}]*${wholeName(name)}\\s*[,}]`);
  return [...statements, ...match?.excerpts ?? []].some((e) => someLine(e.content, (line) => declared.test(line) || listed.test(line)));
}

/** The wrappers that pass the symbol on with `export *`. */
export function starParents(
  symbol: SymbolIdentity,
  barrels: readonly Barrel[],
  named: readonly RipgrepMatch[],
  rootPath: string,
  packages: readonly WorkspacePackageDto[] = []
): readonly string[] {
  if (symbol.name === 'default') return [];
  const matches = new Map(named.map((m) => [toRepositoryRelativePosixPath(m.relativePath, rootPath), m]));
  return barrels
    .filter((b) => b.path !== symbol.file && b.specifiers.some((s) => reaches(s, b.path, symbol.file, packages)))
    .filter((b) => !exportsItself(matches.get(b.path), b.statements, symbol.name))
    .map((b) => b.path);
}

/** Names the wrappers a reference came through, for the relations that carry one line of evidence. */
export function routeNote(identity: SymbolIdentity | undefined): string {
  const path = identity?.starPath;
  return path ? ` through export * in ${path.join(', ')}` : '';
}
