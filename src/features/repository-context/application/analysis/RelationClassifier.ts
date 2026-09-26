/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CanonicalArtifactRole } from '../contract/CanonicalResultModel';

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
}

export interface TargetContext {
  readonly targetType: 'file' | 'symbol';
  readonly targetPath: string;
}

function isDocPath(normPath: string): boolean {
  return (
    normPath.endsWith('.md') ||
    normPath.endsWith('.mdx') ||
    normPath.startsWith('docs/') ||
    normPath.includes('/docs/')
  );
}

function normalizePosixPath(p: string): string {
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

function doesModuleSpecifierMatchTarget(
  specifier: string,
  fromFilePath: string,
  targetPath: string
): boolean {
  const normTarget = targetPath.replace(/\\/g, '/');
  const targetStem = normTarget.replace(/\.[^.]+$/, '');
  const targetBase = targetStem.split('/').pop() ?? '';

  if (specifier.startsWith('.')) {
    const fromDir = fromFilePath.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
    const combined = normalizePosixPath(fromDir ? `${fromDir}/${specifier}` : specifier);
    const combinedStem = combined.replace(/\.[^.]+$/, '');
    return combinedStem === targetStem || normTarget.startsWith(`${combinedStem}/`);
  }

  const specifierStem = specifier.replace(/\.[^.]+$/, '');
  const specifierBase = specifierStem.split('/').pop() ?? '';
  return specifierBase === targetBase && targetStem.endsWith(specifierStem);
}

function matchSymbolCodeRelation(
  trimmed: string,
  targetName: string,
  fromFilePath: string,
  targetPath: string
): RelationClassification | null {
  const pattern = `\\b${targetName}\\b`;
  const hasTargetName = new RegExp(pattern).test(trimmed);
  if (!hasTargetName) return null;

  const isReexport = trimmed.startsWith('export ') && trimmed.includes('from ');
  const isImport = trimmed.startsWith('import ') || trimmed.startsWith('import(') || trimmed.includes('require(');

  if (isReexport || isImport) {
    const specifier = extractModuleSpecifier(trimmed);
    if (!specifier) {
      return { relationType: 'unresolved-reference', confidence: 'low', tier: 4, baseScore: 40 };
    }
    const matches = doesModuleSpecifierMatchTarget(specifier, fromFilePath, targetPath);
    if (!matches) return null;
    return isReexport
      ? { relationType: 'reexports', confidence: 'high', tier: 1, baseScore: 85 }
      : { relationType: 'imports', confidence: 'high', tier: 2, baseScore: 80 };
  }

  // Symbol call / reference without verified module binding degrades to UNRESOLVED_REFERENCE
  return { relationType: 'unresolved-reference', confidence: 'low', tier: 4, baseScore: 40 };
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
    return matchSymbolCodeRelation(trimmed, targetName, filePath, targetContext.targetPath);
  }

  return matchFileCodeRelation(trimmed, targetName);
}
