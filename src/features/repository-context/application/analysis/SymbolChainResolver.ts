/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type { RipgrepMatch } from '../ports';
import { someLine } from './someLine';
import { nameEnd, searchName, wholeName } from './namePattern';
import { findReexportLine } from './reexportLines';
import type { ResolvedTargetDto } from './analysisTypes';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import { entryPointsFor, type WorkspacePackageDto } from './WorkspacePackageResolver';
import { findBarrels, shadows, starParents, type Barrel } from './starReexports';
import type { CanonicalEvidenceDto } from '../contract/CanonicalResultModel';

export interface SymbolIdentity {
  readonly file: string;
  readonly name: string;
  readonly declarationLine?: number;
  readonly kind?: string;
  readonly parent?: SymbolIdentity;
  readonly evidenceChain?: readonly CanonicalEvidenceDto[];
  /** The wrapper files whose `export *` the way to this file goes through. */
  readonly starPath?: readonly string[];
}

export interface SymbolChain {
  readonly root: SymbolIdentity;
  readonly chain: readonly SymbolIdentity[];
  hasSymbol(filePath: string, name: string): boolean;
  findReexportedSymbol(filePath: string): SymbolIdentity | undefined;
}

function normalizePosix(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

function parseExportDecl(line: string, targetName: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('export ')) return false;
  const declRegex = new RegExp(`^export\\s+(?:async\\s+)?(?:function\\*?|const|let|var|class)\\s+${nameEnd(targetName)}`);
  return declRegex.test(trimmed);
}

// A wrapper's export declaration names the symbol, so it is among the searched lines. Consecutive
// lines come as one excerpt. Without it the file is not read: it may be a very large data file.
function hasExportDecl(excerpts: readonly { content: string }[], targetName: string): boolean {
  return excerpts.some((ex) => someLine(ex.content, (line) => parseExportDecl(line, targetName)));
}

function doesSpecifierTargetFile(
  specifier: string,
  fromFile: string,
  targetFile: string
): boolean {
  const normTarget = normalizePosix(targetFile);
  const targetStem = normTarget.replace(/\.[^.]+$/, '');
  if (specifier.startsWith('.')) {
    const fromDir = fromFile.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
    const combined = normalizePosix(fromDir ? `${fromDir}/${specifier}` : specifier);
    const combinedStem = combined.replace(/\.[^.]+$/, '');
    return combinedStem === targetStem || normTarget.startsWith(`${combinedStem}/`);
  }
  const specifierStem = specifier.replace(/\.[^.]+$/, '');
  const specifierBase = specifierStem.split('/').pop() ?? '';
  const targetBase = targetStem.split('/').pop() ?? '';
  return specifierBase === targetBase && targetStem.endsWith(specifierStem);
}

function doesSpecifierTarget(
  specifier: string,
  fromFile: string,
  targetFile: string,
  workspacePackages: readonly WorkspacePackageDto[] = []
): boolean {
  if (doesSpecifierTargetFile(specifier, fromFile, targetFile)) return true;
  const normTarget = normalizePosix(targetFile);
  return entryPointsFor(specifier, workspacePackages).some((ep) => normalizePosix(ep) === normTarget);
}

export class SymbolChainResolver {
  private static async expandChainGeneration(
    currentGen: readonly SymbolIdentity[],
    ports: RepositoryAnalysisPorts,
    visited: Set<string>,
    chain: SymbolIdentity[],
    barrels: readonly Barrel[],
    workspacePackages?: readonly WorkspacePackageDto[]
  ): Promise<SymbolIdentity[]> {
    const nextGen: SymbolIdentity[] = [];
    for (const current of currentGen) {
      const found = await this.findReexportsForSymbol(current, ports, visited, barrels, workspacePackages);
      for (const item of found) {
        if (visited.has(item.file)) continue;
        visited.add(item.file);
        chain.push(item);
        nextGen.push(item);
      }
    }
    return nextGen;
  }

  public static async resolveChain(
    target: ResolvedTargetDto,
    ports: RepositoryAnalysisPorts,
    workspacePackages?: readonly WorkspacePackageDto[]
  ): Promise<SymbolChain> {
    const root: SymbolIdentity = {
      file: target.path,
      name: target.name,
      declarationLine: target.location?.startLine,
      kind: target.kind,
      evidenceChain: [],
    };
    if (target.targetType !== 'symbol' || !ports.ripgrep) {
      return this.createChainResult(root, [root]);
    }

    const chain: SymbolIdentity[] = [root];
    const visitedFiles = new Set<string>([root.file]);
    let currentGen = [root];
    // The first name search runs beside the search for wrappers; the loop below reads its answer.
    const [barrels] = await Promise.all([findBarrels(ports), ports.ripgrep.search(ports.project, searchName(root.name), 0)]);

    for (let depth = 0; depth < 3 && currentGen.length > 0; depth++) {
      currentGen = await this.expandChainGeneration(currentGen, ports, visitedFiles, chain, barrels, workspacePackages);
    }
    return this.createChainResult(root, chain);
  }

  private static checkFileForWrapper(
    posix: string,
    symbol: SymbolIdentity,
    content: string,
    workspacePackages?: readonly WorkspacePackageDto[]
  ): SymbolIdentity | null {
    if (!someLine(content, (l) => parseExportDecl(l, symbol.name))) return null;

    const hasImport = someLine(content, (l) => {
      const trimmed = l.trim();
      if (!trimmed.startsWith('import ')) return false;
      const m = trimmed.match(/\bfrom\s+['"]([^'"]+)['"]/);
      if (!m?.[1]) return false;
      const symRegex = new RegExp(wholeName(symbol.name));
      return symRegex.test(trimmed) && doesSpecifierTarget(m[1], posix, symbol.file, workspacePackages);
    });

    return hasImport ? this.createChildIdentity(posix, symbol.name, 'wrapper', symbol) : null;
  }

  private static createChildIdentity(
    posix: string,
    name: string,
    kind: 'reexport' | 'wrapper',
    parent: SymbolIdentity,
    declarationLine?: number
  ): SymbolIdentity {
    const edgeKind = kind === 'wrapper' ? 'wrapper' : 'reexports';
    const detail = kind === 'wrapper'
      ? `wraps ${name} from ${parent.file}`
      : `reexports ${name} from ${parent.file}`;
    const hopEdge: CanonicalEvidenceDto = {
      id: `impact:${edgeKind}:${posix}->${parent.file}`,
      kind: edgeKind,
      path: posix,
      relatedPath: parent.file,
      relatedSymbol: name,
      detail,
    };
    return {
      file: posix,
      name,
      declarationLine,
      kind,
      parent,
      starPath: parent.starPath,
      evidenceChain: [hopEdge, ...(parent.evidenceChain ?? [])],
    };
  }

  private static async inspectMatchItem(
    posix: string,
    match: RipgrepMatch,
    symbol: SymbolIdentity,
    ports: RepositoryAnalysisPorts,
    barrels: readonly Barrel[],
    workspacePackages?: readonly WorkspacePackageDto[]
  ): Promise<SymbolIdentity | null> {
    const excerpts = match.excerpts ?? [];
    const read = (await ports.moduleStatements?.read(ports.project, posix)) ?? [];
    // The wrapper's own export of the name hides the one its `export *` would bring.
    const targets = [symbol.file, ...barrels.map((b) => b.path)];
    const hidden = await shadows(ports, posix, symbol.name, targets, workspacePackages);
    const statements = hidden ? read.filter((s) => !s.content.startsWith('export * ')) : read;
    const reexport = findReexportLine([...statements, ...excerpts], symbol.name, (specifier) =>
      doesSpecifierTarget(specifier, posix, symbol.file, workspacePackages));
    if (reexport) {
      return this.createChildIdentity(posix, reexport.exportedName, 'reexport', symbol, reexport.lineNumber);
    }
    const undecoded = (match.undecodedLines ?? []).map((content) => ({ content }));
    if (!hasExportDecl([...excerpts, ...undecoded], symbol.name)) return null;
    try {
      const content = await ports.fileContentPort.read(ports.project, posix);
      if (!content) return null;
      return this.checkFileForWrapper(posix, symbol, content, workspacePackages);
    } catch {
      return null;
    }
  }

  private static async findReexportsForSymbol(
    symbol: SymbolIdentity,
    ports: RepositoryAnalysisPorts,
    visited: Set<string>,
    barrels: readonly Barrel[],
    workspacePackages?: readonly WorkspacePackageDto[]
  ): Promise<SymbolIdentity[]> {
    if (!ports.ripgrep) return [];
    try {
      const res = await ports.ripgrep.search(ports.project, searchName(symbol.name), 0);
      const results: SymbolIdentity[] = [];
      for (const m of res.matches) {
        const posix = toRepositoryRelativePosixPath(m.relativePath, ports.project.rootPath);
        if (visited.has(posix)) continue;
        const item = await this.inspectMatchItem(posix, m, symbol, ports, barrels, workspacePackages);
        if (item) results.push(item);
      }
      const taken = new Set([...visited, ...results.map((r) => r.file)]);
      for (const barrel of await starParents(symbol, barrels, ports, workspacePackages)) {
        if (taken.has(barrel)) continue;
        const child = this.createChildIdentity(barrel, symbol.name, 'reexport', symbol);
        results.push({ ...child, starPath: [barrel, ...(symbol.starPath ?? [])] });
      }
      return results;
    } catch {
      return [];
    }
  }

  private static createChainResult(root: SymbolIdentity, chain: readonly SymbolIdentity[]): SymbolChain {
    const chainList = Object.freeze([...chain]);
    return {
      root,
      chain: chainList,
      hasSymbol: (filePath: string, name: string) =>
        chainList.some((s) => s.file === filePath && s.name === name),
      findReexportedSymbol: (filePath: string) =>
        chainList.find((s) => s.file === filePath),
    };
  }
}
