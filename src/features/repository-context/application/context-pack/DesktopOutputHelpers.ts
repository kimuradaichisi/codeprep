import type { CandidateFile } from '../../domain/CandidateFile';
import type { PackMode } from '../../domain/context-pack/PackMode';
import type { Project } from '../../domain/Project';
import type { SourceExcerpt } from '../../domain/SourceExcerpt';
import type { DependencyScanner } from '../../../engine/application/DependencyScanner';
import type {
  AnalysisWarning,
  DesktopContextFile,
  FileContentPort,
  ProjectFilePort,
} from '../ports';
import { createProjectFileList, type ProjectFileList } from '../projectFileList';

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

export type DependencySources = Readonly<{
  fileContent: FileContentPort;
  dependencyScanner: DependencyScanner;
  files: ProjectFilePort;
}>;

type Traversal = Readonly<{
  sources: DependencySources;
  listFiles: ProjectFileList;
  visited: Set<string>;
  queue: Array<[CandidateFile, number]>;
  resolved: ResolvedCandidate[];
}>;

/** 依存関係を含めた候補リストを解決する */
export async function resolveCandidateDependencies(
  candidates: readonly CandidateFile[],
  projects: readonly Project[],
  sources: DependencySources,
  includeDependencies?: boolean
): Promise<ResolvedCandidate[]> {
  const resolved: ResolvedCandidate[] = candidates.map((c) => ({
    candidate: c,
    forcedMode: c.packMode,
  }));
  if (!includeDependencies) return resolved;
  await traverseDependencies(candidates, projects, {
    sources,
    listFiles: createProjectFileList(sources.files),
    visited: new Set(candidates.map((c) => c.relativePath)),
    queue: candidates.map((c) => [c, 0]),
    resolved,
  });
  return resolved;
}

async function traverseDependencies(
  candidates: readonly CandidateFile[],
  projects: readonly Project[],
  traversal: Traversal
): Promise<void> {
  while (traversal.queue.length > 0) {
    const [curr, depth] = traversal.queue.shift()!;
    const project = projects.find((p) => p.id === curr.projectId);
    if (depth >= 2 || !project) continue;
    await processDependencyItem(curr, depth, project, traversal);
  }
}

async function processDependencyItem(
  curr: CandidateFile,
  depth: number,
  project: Project,
  traversal: Traversal
): Promise<void> {
  const { fileContent, dependencyScanner } = traversal.sources;
  const content = await fileContent.read(project, curr.relativePath);
  if (content === undefined) return;
  const files = (await traversal.listFiles(project)).map((f) => f.relativePath);
  for (const depPath of await dependencyScanner.findDependencies(curr.relativePath, content, files)) {
    if (traversal.visited.has(depPath) || !(await fileContent.canRead(project, depPath))) continue;
    addDependencyCandidate(depPath, curr.projectId, depth, traversal);
  }
}

function addDependencyCandidate(depPath: string, projectId: string, depth: number, traversal: Traversal): void {
  traversal.visited.add(depPath);
  const depCandidate = {
    projectId,
    relativePath: depPath,
    reasons: ['pathAffinity'],
    excluded: false,
  } as CandidateFile;
  traversal.queue.push([depCandidate, depth + 1]);
  traversal.resolved.push({ candidate: depCandidate, forcedMode: 'skeleton' });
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
