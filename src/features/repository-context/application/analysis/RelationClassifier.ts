/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CanonicalArtifactRole } from '../contract/CanonicalResultModel';
import type { SymbolChain, SymbolIdentity } from './SymbolChainResolver';
import type { WorkspacePackageDto } from './WorkspacePackageResolver';

export type ClassifiedRelationType =
  | 'calls'
  | 'imports'
  | 'reexports'
  | 'tests'
  | 'mentions'
  | 'unresolved-reference'
  | 'depends-on';

export interface RelationClassification {
  readonly relationType: ClassifiedRelationType;
  readonly confidence: 'high' | 'medium' | 'low';
  readonly tier: number;
  readonly baseScore: number;
  readonly source?: string;
  readonly matchedTargetFile?: string;
  readonly matchedSymbolIdentity?: SymbolIdentity;
}

export interface TargetContext {
  readonly targetType: 'file' | 'symbol';
  readonly targetPath: string;
  readonly symbolChain?: SymbolChain;
  readonly workspacePackages?: readonly WorkspacePackageDto[];
}

function isDocPath(normPath: string): boolean {
  return (
    normPath.endsWith('.md') ||
    normPath.endsWith('.mdx') ||
    normPath.startsWith('docs/') ||
    normPath.includes('/docs/')
  );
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

function extractModuleSpecifier(trimmed: string): string | null {
  const fromMatch = trimmed.match(/\bfrom\s+['"]([^'"]+)['"]/);
  if (fromMatch?.[1]) return fromMatch[1];
  const reqMatch = trimmed.match(/require\(\s*['"]([^'"]+)['"]\s*\)/);
  if (reqMatch?.[1]) return reqMatch[1];
  return null;
}

function parseNamedImports(trimmed: string): Array<{ importedName: string; localName: string }> {
  const match = trimmed.match(/\{([^}]+)\}/);
  if (!match?.[1]) return [];
  const parts = match[1].split(',').map((p) => p.trim()).filter(Boolean);
  const results: Array<{ importedName: string; localName: string }> = [];
  for (const part of parts) {
    const aliasMatch = part.match(/^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/);
    if (aliasMatch?.[1] && aliasMatch[2]) {
      results.push({ importedName: aliasMatch[1], localName: aliasMatch[2] });
    } else {
      results.push({ importedName: part, localName: part });
    }
  }
  return results;
}

function doesLocalModuleMatchTarget(specifier: string, fromFile: string, targetFile: string): boolean {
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

function doesWorkspacePackageMatch(
  specifier: string,
  targetContext: TargetContext
): boolean {
  if (!targetContext.workspacePackages) return false;
  const allTargetFiles = new Set([
    normalizePosix(targetContext.targetPath),
    ...(targetContext.symbolChain?.chain.map((c) => normalizePosix(c.file)) ?? []),
  ]);

  for (const pkg of targetContext.workspacePackages) {
    if (specifier === pkg.name || specifier.startsWith(`${pkg.name}/`)) {
      for (const ep of pkg.entryPoints) {
        if (allTargetFiles.has(normalizePosix(ep))) return true;
      }
    }
  }
  return false;
}

interface ModuleTargetMatch {
  readonly matched: boolean;
  readonly isWorkspace: boolean;
  readonly matchedTargetFile?: string;
  readonly matchedIdentity?: SymbolIdentity;
}

function matchWorkspaceTarget(
  specifier: string,
  targetContext: TargetContext
): ModuleTargetMatch {
  if (!targetContext.workspacePackages) return { matched: false, isWorkspace: false };
  for (const pkg of targetContext.workspacePackages) {
    if (specifier === pkg.name || specifier.startsWith(`${pkg.name}/`)) {
      for (const ep of pkg.entryPoints) {
        const normEp = normalizePosix(ep);
        if (normEp === normalizePosix(targetContext.targetPath)) {
          return { matched: true, isWorkspace: true, matchedTargetFile: targetContext.targetPath };
        }
        const id = targetContext.symbolChain?.chain.find((c) => normalizePosix(c.file) === normEp);
        if (id) {
          return { matched: true, isWorkspace: true, matchedTargetFile: id.file, matchedIdentity: id };
        }
      }
    }
  }
  return { matched: false, isWorkspace: false };
}

function doesModuleTargetSymbol(
  specifier: string,
  fromFilePath: string,
  targetContext: TargetContext
): ModuleTargetMatch {
  if (doesLocalModuleMatchTarget(specifier, fromFilePath, targetContext.targetPath)) {
    return { matched: true, isWorkspace: false, matchedTargetFile: targetContext.targetPath };
  }
  if (targetContext.symbolChain) {
    for (const identity of targetContext.symbolChain.chain) {
      if (doesLocalModuleMatchTarget(specifier, fromFilePath, identity.file)) {
        return { matched: true, isWorkspace: false, matchedTargetFile: identity.file, matchedIdentity: identity };
      }
    }
  }
  return matchWorkspaceTarget(specifier, targetContext);
}

function isSymbolImported(
  namedImports: Array<{ importedName: string; localName: string }>,
  targetName: string,
  targetContext: TargetContext
): boolean {
  const candidateNames = new Set([
    targetName,
    ...(targetContext.symbolChain?.chain.map((c) => c.name) ?? []),
  ]);
  return namedImports.some((ni) => candidateNames.has(ni.importedName));
}

function matchSymbolImportRelation(
  trimmed: string,
  specifier: string,
  targetName: string,
  fromFilePath: string,
  targetContext: TargetContext
): RelationClassification | null {
  const named = parseNamedImports(trimmed);
  const hasTarget = isSymbolImported(named, targetName, targetContext);
  if (hasTarget) {
    const check = doesModuleTargetSymbol(specifier, fromFilePath, targetContext);
    if (!check.matched) return null;
    return {
      relationType: 'imports',
      confidence: 'high',
      tier: 2,
      baseScore: 80,
      source: check.isWorkspace ? 'resolved-workspace-binding' : 'resolved-local-binding',
      matchedTargetFile: check.matchedTargetFile,
      matchedSymbolIdentity: check.matchedIdentity,
    };
  }
  if (trimmed.includes('* as ') && doesModuleTargetSymbol(specifier, fromFilePath, targetContext).matched) {
    return { relationType: 'unresolved-reference', confidence: 'low', tier: 4, baseScore: 40 };
  }
  return null;
}

function matchSymbolCodeRelation(
  trimmed: string,
  targetName: string,
  fromFilePath: string,
  targetContext: TargetContext
): RelationClassification | null {
  const isReexport = trimmed.startsWith('export ') && trimmed.includes('from ');
  const isImport = trimmed.startsWith('import ') || trimmed.startsWith('import(') || trimmed.includes('require(');
  const specifier = extractModuleSpecifier(trimmed);

  if (isReexport && specifier) {
    const check = doesModuleTargetSymbol(specifier, fromFilePath, targetContext);
    if (!check.matched) return null;
    return {
      relationType: 'reexports',
      confidence: 'high',
      tier: 1,
      baseScore: 85,
      source: 'resolved-reexport',
      matchedTargetFile: check.matchedTargetFile,
      matchedSymbolIdentity: check.matchedIdentity,
    };
  }
  if (isImport && specifier) {
    return matchSymbolImportRelation(trimmed, specifier, targetName, fromFilePath, targetContext);
  }
  if (new RegExp(`\\b${targetName}\\b`).test(trimmed)) {
    return { relationType: 'unresolved-reference', confidence: 'low', tier: 4, baseScore: 40 };
  }
  return null;
}

function matchFileCodeRelation(trimmed: string, targetName: string): RelationClassification {
  const stem = targetName.replace(/\.[^.]+$/, '');
  const pattern = stem === targetName ? `\\b${targetName}\\b` : `(?:\\b${targetName}\\b|\\b${stem}\\b)`;

  const reexportRegex = new RegExp(`^export\\s+(?:\\*|{[^}]*}).*?\\bfrom\\s+['"][^'"]*${pattern}`);
  if (reexportRegex.test(trimmed)) {
    return { relationType: 'reexports', confidence: 'high', tier: 1, baseScore: 85 };
  }

  const isImportStmt = trimmed.startsWith('import ') || trimmed.startsWith('import(') || trimmed.includes('require(');
  if (isImportStmt && new RegExp(pattern).test(trimmed)) {
    return { relationType: 'imports', confidence: 'high', tier: 2, baseScore: 80 };
  }

  const callRegex = new RegExp(`(?:\\bnew\\s+|\\bawait\\s+)?${pattern}\\s*(?:<[^>]+>)?\\s*\\(`);
  if (callRegex.test(trimmed)) {
    return { relationType: 'calls', confidence: 'high', tier: 1, baseScore: 95 };
  }

  return { relationType: 'unresolved-reference', confidence: 'low', tier: 4, baseScore: 40 };
}

export function classifyLineRelation(
  line: string,
  targetName: string,
  filePath: string,
  role?: CanonicalArtifactRole,
  targetContext?: TargetContext
): RelationClassification | null {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  if (role === 'DOC' || isDocPath(norm)) {
    return { relationType: 'mentions', confidence: 'high', tier: 5, baseScore: 20 };
  }

  const trimmed = line.trim();
  if (targetContext?.targetType === 'symbol') {
    return matchSymbolCodeRelation(trimmed, targetName, filePath, targetContext);
  }

  return matchFileCodeRelation(trimmed, targetName);
}

