/*
 * Copyright 2026 CodePrep Contributors
 */
import type { Project } from '../../domain/Project';
import type { AnalysisWarning, ProjectFilePort, RipgrepMatch, RipgrepPort } from '../ports';
import { toPublicWarning } from '../contract/searchWarnings';
import { toRepositoryRelativePosixPath } from '../../../../shared/path/pathNormalization';
import type { CanonicalArtifactRole } from '../contract/CanonicalResultModel';
import type { ResolvedTargetDto, AnalysisTargetType } from './analysisTypes';
import { findDeclarationLines, laterStanding } from './declarationLines';
import { escapeRegExp, isScriptPath, searchName } from './namePattern';
import type { ModuleStatementPort } from './analysisPorts';
import { excludedFileMessage, isSensitivePath } from '../../../../shared/filesystem/sensitivePath';

export interface SymbolCandidateRef {
  readonly path: string;
  readonly line?: number;
}

export class TargetResolutionError extends Error {
  constructor(
    public readonly code: 'TARGET_NOT_FOUND' | 'AMBIGUOUS_SYMBOL' | 'UNSUPPORTED_TARGET_TYPE' | 'SEARCH_UNAVAILABLE',
    message: string,
    public readonly suggestedAction?: string,
    public readonly candidates?: readonly SymbolCandidateRef[]
  ) {
    super(message);
    this.name = 'TargetResolutionError';
  }
}

function isConfigArtifact(base: string): boolean {
  if (base === 'package.json' || (base.startsWith('tsconfig') && base.endsWith('.json'))) return true;
  if (/(?:^|\.)(?:eslint|prettier|vite|vitest|rollup|webpack|babel|jest|turbo|nx)\.config\.[a-z0-9]+$/i.test(base)) return true;
  if (/\.(ya?ml|toml|ini)$/i.test(base)) return true;
  if (base.startsWith('.') && !/\.(ts|tsx|js|jsx)$/i.test(base)) return true;
  return false;
}

export function classifyArtifactRole(relativePath: string): CanonicalArtifactRole {
  const norm = relativePath.replace(/\\/g, '/').toLowerCase();
  const base = norm.split('/').pop() ?? '';
  if (norm.includes('__tests__') || base.includes('.test.') || base.includes('.spec.')) {
    return 'TEST';
  }
  if (base.endsWith('.md') || base.endsWith('.mdx') || norm.startsWith('docs/') || norm.includes('/docs/')) {
    return 'DOC';
  }
  if (isConfigArtifact(base)) {
    return 'CONFIG';
  }
  if (/\.(ts|tsx|js|jsx|py|go|rs|java|c|cpp|rb)$/i.test(base)) {
    return 'IMPLEMENTATION';
  }
  return 'OTHER';
}

function resolveFileTarget(
  target: string,
  allFiles: readonly { relativePath: string }[],
  project: Project
): ResolvedTargetDto {
  const normTarget = toRepositoryRelativePosixPath(target, project.rootPath);
  const exact = allFiles.find((f) => f.relativePath === normTarget);
  if (exact) {
    return {
      targetType: 'file',
      name: exact.relativePath.split('/').pop() ?? exact.relativePath,
      path: exact.relativePath,
      artifactRole: classifyArtifactRole(exact.relativePath),
    };
  }
  const suffixMatch = allFiles.filter((f) => f.relativePath.endsWith(`/${normTarget}`) || f.relativePath === normTarget);
  if (suffixMatch.length === 1 && suffixMatch[0]) {
    const f = suffixMatch[0];
    return {
      targetType: 'file',
      name: f.relativePath.split('/').pop() ?? f.relativePath,
      path: f.relativePath,
      artifactRole: classifyArtifactRole(f.relativePath),
    };
  }
  throw new TargetResolutionError(
    'TARGET_NOT_FOUND',
    `File target not found: ${target}`,
    'Run `codeprep commands --json` or verify the file path.'
  );
}

interface ScoredDeclaration {
  readonly path: string;
  readonly line: number;
  readonly score: number;
}

function extractDeclarationsFromMatch(match: RipgrepMatch, target: string, rootPath: string): ScoredDeclaration[] {
  const posixPath = toRepositoryRelativePosixPath(match.relativePath, rootPath);
  const isTest = classifyArtifactRole(posixPath) === 'TEST';
  return findDeclarationLines(match.excerpts ?? [], target, isTest).map((found) => ({ path: posixPath, ...found }));
}

// A line that may continue a statement: the name opens it or follows a comma.
const continuedLine = (target: string): RegExp =>
  new RegExp(`(?:^|,)\\s*${escapeRegExp(target)}\\s*(?:!?\\s*[:=]|[,;]|$)`, 'm');

async function laterInFile(
  match: RipgrepMatch, target: string, project: Project, statements: ModuleStatementPort
): Promise<ScoredDeclaration[]> {
  const path = toRepositoryRelativePosixPath(match.relativePath, project.rootPath);
  const continued = continuedLine(target);
  if (!isScriptPath(path) || !match.excerpts?.some((e) => continued.test(e.content))) return [];
  const isTest = classifyArtifactRole(path) === 'TEST';
  const found = await statements.laterDeclarations(project, path, target);
  return found.map(({ line, exported }) => ({ path, line, score: laterStanding(exported, isTest) }));
}

// A statement written over several lines says what it declares only when its file is parsed. That is
// done when no line declared the name, so a declaration that was found before is still the one chosen.
async function declarationsOf(
  matches: readonly RipgrepMatch[], target: string, project: Project,
  targetPath?: string, statements?: ModuleStatementPort
): Promise<readonly ScoredDeclaration[]> {
  const byLine = matches.flatMap((m) => extractDeclarationsFromMatch(m, target, project.rootPath));
  if (!statements || byLine.some((c) => !targetPath || c.path === targetPath)) return byLine;
  const inScope = matches.filter((m) =>
    !targetPath || toRepositoryRelativePosixPath(m.relativePath, project.rootPath) === targetPath);
  return (await Promise.all(inScope.map((m) => laterInFile(m, target, project, statements)))).flat();
}

function selectDeclarationInFile(
  candidates: readonly ScoredDeclaration[],
  target: string,
  filePath: string
): ScoredDeclaration {
  const inScope = candidates.filter((c) => c.path === filePath);
  if (inScope.length === 0) {
    throw new TargetResolutionError(
      'TARGET_NOT_FOUND',
      `Symbol '${target}' declaration not found in file: ${filePath}`,
      'Verify the symbol name and declaring file.'
    );
  }
  const sorted = [...inScope].sort((a, b) => b.score - a.score || a.line - b.line);
  return sorted[0]!;
}

function selectBestDeclaration(
  candidates: readonly ScoredDeclaration[],
  target: string
): ScoredDeclaration {
  if (candidates.length === 0) {
    throw new TargetResolutionError(
      'TARGET_NOT_FOUND',
      `Symbol target declaration not found: ${target}`,
      'Verify the symbol name or try inspecting the containing file.'
    );
  }

  const sorted = [...candidates].sort((a, b) => b.score - a.score || a.line - b.line);
  const bestScore = sorted[0]?.score ?? 0;
  const topTier = sorted.filter((c) => c.score === bestScore);

  // 異なるパスに同格の最高スコア定義が複数存在する場合は曖昧性エラー
  const distinctPaths = Array.from(new Set(topTier.map((c) => c.path)));
  if (distinctPaths.length > 1) {
    const candRefs = distinctPaths.map((p) => ({ path: p, line: topTier.find((c) => c.path === p)?.line }));
    throw new TargetResolutionError(
      'AMBIGUOUS_SYMBOL',
      `Symbol '${target}' has multiple declarations across files.`,
      'Specify the declaring file with --file.',
      candRefs
    );
  }

  return topTier[0]!;
}

function rejectSensitiveFile(file: string): void {
  if (!isSensitivePath(file)) return;
  throw new TargetResolutionError('TARGET_NOT_FOUND', excludedFileMessage(file), 'Its content is never read.');
}

async function validateDeclaringFile(
  declaringFile: string | undefined,
  project: Project,
  filesPort?: ProjectFilePort
): Promise<string | undefined> {
  if (!declaringFile) return undefined;
  const targetPath = toRepositoryRelativePosixPath(declaringFile, project.rootPath);
  rejectSensitiveFile(targetPath);
  if (!filesPort) return targetPath;
  const allFiles = await filesPort.list(project);
  if (!allFiles.some((f) => f.relativePath === targetPath)) {
    throw new TargetResolutionError(
      'TARGET_NOT_FOUND',
      `Declaring file not found: ${declaringFile}`,
      'Verify the file path provided in --file.'
    );
  }
  return targetPath;
}

function searchUnavailableError(target: string, warning: AnalysisWarning): TargetResolutionError {
  return new TargetResolutionError(
    'SEARCH_UNAVAILABLE',
    `Symbol search could not be executed: ${target}. ${toPublicWarning(warning)}`,
    'Make sure `rg --version` succeeds (see `codeprep status`), then retry.'
  );
}

async function resolveSymbolTarget(
  target: string,
  project: Project,
  filesPort?: ProjectFilePort,
  ripgrep?: RipgrepPort,
  declaringFile?: string,
  statements?: ModuleStatementPort
): Promise<ResolvedTargetDto> {
  if (!ripgrep) {
    throw new TargetResolutionError('TARGET_NOT_FOUND', `Symbol search unavailable: ${target}`);
  }
  const targetPath = await validateDeclaringFile(declaringFile, project, filesPort);
  const result = await ripgrep.search(project, searchName(target), 0);
  if (result.warning && result.matches.length === 0) throw searchUnavailableError(target, result.warning);
  const allScored = await declarationsOf(result.matches, target, project, targetPath, statements);
  const best = targetPath
    ? selectDeclarationInFile(allScored, target, targetPath)
    : selectBestDeclaration(allScored, target);

  return {
    targetType: 'symbol',
    name: target,
    path: best.path,
    kind: 'symbol',
    artifactRole: classifyArtifactRole(best.path),
    location: { startLine: best.line, endLine: best.line },
  };
}

export class RepositoryTargetResolver {
  public static async resolve(
    targetType: AnalysisTargetType,
    target: string,
    project: Project,
    filesPort: ProjectFilePort,
    ripgrep?: RipgrepPort,
    declaringFile?: string,
    statements?: ModuleStatementPort
  ): Promise<ResolvedTargetDto> {
    if (!target || target.trim().length === 0) {
      throw new TargetResolutionError('UNSUPPORTED_TARGET_TYPE', 'Target identifier cannot be empty.');
    }
    if (targetType === 'file') {
      rejectSensitiveFile(toRepositoryRelativePosixPath(target, project.rootPath));
      const allFiles = await filesPort.list(project);
      return resolveFileTarget(target, allFiles, project);
    }
    if (targetType === 'symbol') {
      return resolveSymbolTarget(target, project, filesPort, ripgrep, declaringFile, statements);
    }
    throw new TargetResolutionError('UNSUPPORTED_TARGET_TYPE', `Unsupported target type: ${String(targetType)}`);
  }
}
