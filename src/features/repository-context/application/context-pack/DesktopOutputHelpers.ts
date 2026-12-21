import * as path from 'path';
import type { CandidateFile } from '../../domain/CandidateFile';
import type { PackMode } from '../../domain/context-pack/PackMode';
import type { Project } from '../../domain/Project';
import type { SourceExcerpt } from '../../domain/SourceExcerpt';
import type { DependencyScanner } from '../../../engine/application/DependencyScanner';
import type {
  AnalysisWarning,
  DesktopContextFile,
  FileContentPort,
} from '../ports';

export type ResolvedCandidate = {
  candidate: CandidateFile;
  forcedMode?: PackMode;
};

export type ReadCandidateResult = {
  item: ResolvedCandidate;
  content: string | undefined;
  error: 'unreadable' | 'oversized' | undefined;
};

export type ScoredReadResult = Readonly<ReadCandidateResult & { score: number }>;

const DEPENDENCY_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.json'];

/** 依存関係を含めた候補リストを解決する */
export async function resolveCandidateDependencies(
  candidates: readonly CandidateFile[],
  projects: readonly Project[],
  fileContent: FileContentPort,
  dependencyScanner: DependencyScanner,
  includeDependencies?: boolean
): Promise<ResolvedCandidate[]> {
  const resolved: ResolvedCandidate[] = candidates.map((c) => ({
    candidate: c,
    forcedMode: c.packMode,
  }));
  if (!includeDependencies) return resolved;
  await traverseDependencies(candidates, projects, fileContent, dependencyScanner, resolved);
  return resolved;
}

async function traverseDependencies(
  candidates: readonly CandidateFile[],
  projects: readonly Project[],
  fileContent: FileContentPort,
  dependencyScanner: DependencyScanner,
  resolved: ResolvedCandidate[]
): Promise<void> {
  const visited = new Set<string>(candidates.map((c) => c.relativePath));
  const queue: Array<[CandidateFile, number]> = candidates.map((c) => [c, 0]);

  while (queue.length > 0) {
    const [curr, depth] = queue.shift()!;
    if (depth >= 2) continue;
    await processDependencyItem(curr, depth, projects, fileContent, dependencyScanner, visited, queue, resolved);
  }
}

async function processDependencyItem(
  curr: CandidateFile,
  depth: number,
  projects: readonly Project[],
  fileContent: FileContentPort,
  dependencyScanner: DependencyScanner,
  visited: Set<string>,
  queue: Array<[CandidateFile, number]>,
  resolved: ResolvedCandidate[]
): Promise<void> {
  const project = projects.find((p) => p.id === curr.projectId);
  if (!project) return;
  const content = await fileContent.read(project, curr.relativePath);
  if (content === undefined) return;
  const deps = await dependencyScanner.findDependencies(curr.relativePath, content, project.rootPath);
  for (const depPath of deps) {
    await addDependencyCandidate(depPath, curr, depth, project, fileContent, visited, queue, resolved);
  }
}

async function addDependencyCandidate(
  depPath: string,
  curr: CandidateFile,
  depth: number,
  project: Project,
  fileContent: FileContentPort,
  visited: Set<string>,
  queue: Array<[CandidateFile, number]>,
  resolved: ResolvedCandidate[]
): Promise<void> {
  const resolvedDepPath = await resolveWithExtensions(fileContent, project, depPath);
  if (!resolvedDepPath || visited.has(resolvedDepPath)) return;

  visited.add(resolvedDepPath);
  const depCandidate = {
    projectId: curr.projectId,
    relativePath: resolvedDepPath,
    reasons: ['pathAffinity'],
    excluded: false,
  } as CandidateFile;
  queue.push([depCandidate, depth + 1]);
  resolved.push({ candidate: depCandidate, forcedMode: 'skeleton' });
}

async function resolveWithExtensions(
  fileContent: FileContentPort,
  project: Project,
  relativePath: string
): Promise<string | undefined> {
  if (path.extname(relativePath)) {
    return (await fileContent.canRead(project, relativePath)) ? relativePath : undefined;
  }
  return findReadableExtensionPath(fileContent, project, relativePath);
}

async function findReadableExtensionPath(
  fileContent: FileContentPort,
  project: Project,
  relativePath: string
): Promise<string | undefined> {
  for (const ext of DEPENDENCY_EXTENSIONS) {
    const candidate = relativePath + ext;
    if (await fileContent.canRead(project, candidate)) {
      return candidate;
    }
  }
  return undefined;
}

/** マッチしたスニペット出力を構築する */
export function buildMatchedSnippets(
  candidates: readonly CandidateFile[]
): Readonly<{ files: readonly DesktopContextFile[]; warnings: readonly AnalysisWarning[] }> {
  const files: DesktopContextFile[] = [];
  const warnings: AnalysisWarning[] = [];
  for (const c of candidates) {
    appendCandidateExcerpts(c, files, warnings);
  }
  return { files, warnings };
}

function appendCandidateExcerpts(
  candidate: CandidateFile,
  files: DesktopContextFile[],
  warnings: AnalysisWarning[]
): void {
  if (!candidate.excerpts || candidate.excerpts.length === 0) {
    warnings.push(missingExcerptWarning(candidate));
    return;
  }
  candidate.excerpts.forEach((e) => files.push(excerptFile(candidate.relativePath, e)));
}

function excerptFile(filePath: string, excerpt: SourceExcerpt): DesktopContextFile {
  return {
    relativePath: `${filePath}:${excerpt.startLine}-${excerpt.endLine}`,
    content: excerpt.content,
  };
}

export function isOversizedContent(content: string, maxFileSizeKB: number): boolean {
  return new TextEncoder().encode(content).byteLength > maxFileSizeKB * 1024;
}

export function estimateFilePayloadSize(_relativePath: string, content: string): number {
  return new TextEncoder().encode(content).byteLength;
}

export function unreadableWarning(candidate: CandidateFile): AnalysisWarning {
  return {
    kind: 'unreadableFile',
    projectId: candidate.projectId,
    relativePath: candidate.relativePath,
    message: `${candidate.relativePath} cannot be read.`,
  };
}

export function oversizedWarning(candidate: CandidateFile): AnalysisWarning {
  return {
    kind: 'oversizedFile',
    projectId: candidate.projectId,
    relativePath: candidate.relativePath,
    message: `${candidate.relativePath} exceeds the output size limit.`,
  };
}

export function budgetExcludedWarning(candidate: CandidateFile): AnalysisWarning {
  return {
    kind: 'oversizedFile',
    projectId: candidate.projectId,
    relativePath: candidate.relativePath,
    message: `File ${candidate.relativePath} was excluded to fit the token budget.`,
  };
}

function missingExcerptWarning(candidate: CandidateFile): AnalysisWarning {
  return {
    kind: 'missingExcerpt',
    projectId: candidate.projectId,
    relativePath: candidate.relativePath,
    message: `No excerpts available for ${candidate.relativePath}.`,
  };
}
