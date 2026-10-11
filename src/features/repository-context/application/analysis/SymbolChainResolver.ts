/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryAnalysisPorts } from './analysisPorts';
import type { ResolvedTargetDto } from './analysisTypes';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';

export interface SymbolIdentity {
  readonly file: string;
  readonly name: string;
  readonly declarationLine?: number;
  readonly kind?: string;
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

function parseReexportLine(
  line: string,
  targetName: string
): { exportedName: string; specifier: string } | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('export ') || !trimmed.includes('from ')) return null;
  const specifierMatch = trimmed.match(/\bfrom\s+['"]([^'"]+)['"]/);
  if (!specifierMatch?.[1]) return null;
  const specifier = specifierMatch[1];

  // export * from './parse'
  if (/^export\s+\*\s+from\b/.test(trimmed)) {
    return { exportedName: targetName, specifier };
  }

  // export { readConfig as customName } from './parse'
  const aliasRegex = new RegExp(`\\b${targetName}\\s+as\\s+([A-Za-z0-9_$]+)`);
  const aliasMatch = trimmed.match(aliasRegex);
  if (aliasMatch?.[1]) {
    return { exportedName: aliasMatch[1], specifier };
  }

  // export { readConfig } from './parse'
  const directRegex = new RegExp(`\\b${targetName}\\b`);
  if (directRegex.test(trimmed)) {
    return { exportedName: targetName, specifier };
  }

  return null;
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

export class SymbolChainResolver {
  private static async expandChainGeneration(
    currentGen: readonly SymbolIdentity[],
    ports: RepositoryAnalysisPorts,
    visited: Set<string>,
    chain: SymbolIdentity[]
  ): Promise<SymbolIdentity[]> {
    const nextGen: SymbolIdentity[] = [];
    for (const current of currentGen) {
      const found = await this.findReexportsForSymbol(current, ports, visited);
      for (const item of found) {
        visited.add(item.file);
        chain.push(item);
        nextGen.push(item);
      }
    }
    return nextGen;
  }

  public static async resolveChain(
    target: ResolvedTargetDto,
    ports: RepositoryAnalysisPorts
  ): Promise<SymbolChain> {
    const root: SymbolIdentity = {
      file: target.path,
      name: target.name,
      declarationLine: target.location?.startLine,
      kind: target.kind,
    };
    if (target.targetType !== 'symbol' || !ports.ripgrep) {
      return this.createChainResult(root, [root]);
    }

    const chain: SymbolIdentity[] = [root];
    const visitedFiles = new Set<string>([root.file]);
    let currentGen = [root];

    for (let depth = 0; depth < 3 && currentGen.length > 0; depth++) {
      currentGen = await this.expandChainGeneration(currentGen, ports, visitedFiles, chain);
    }
    return this.createChainResult(root, chain);
  }

  private static async findReexportsForSymbol(
    symbol: SymbolIdentity,
    ports: RepositoryAnalysisPorts,
    visited: Set<string>
  ): Promise<SymbolIdentity[]> {
    if (!ports.ripgrep) return [];
    try {
      const res = await ports.ripgrep.search(ports.project, `\\b${symbol.name}\\b`, 0);
      const results: SymbolIdentity[] = [];
      for (const m of res.matches) {
        const posix = toRepositoryRelativePosixPath(m.relativePath, ports.project.rootPath);
        if (visited.has(posix)) continue;
        for (const ex of m.excerpts ?? []) {
          const parsed = parseReexportLine(ex.content, symbol.name);
          if (!parsed) continue;
          if (doesSpecifierTargetFile(parsed.specifier, posix, symbol.file)) {
            results.push({
              file: posix,
              name: parsed.exportedName,
              declarationLine: ex.startLine,
              kind: 'reexport',
            });
            break;
          }
        }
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
