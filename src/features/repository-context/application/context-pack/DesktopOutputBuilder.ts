import type { CandidateFile } from '../../domain/CandidateFile';
import { scoreCandidate } from '../../domain/discovery/FileScorer';
import type { PackMode } from '../../domain/context-pack/PackMode';
import type { Project } from '../../domain/Project';
import type {
  AnalysisWarning,
  DesktopContextFile,
  FileContentPort,
  ProjectFilePort,
} from '../ports';
import type { RegexSkeletonExtractor } from '../../../engine/domain/RegexSkeletonExtractor';
import { DependencyScanner } from '../../../engine/application/DependencyScanner';
import {
  budgetExcludedWarning,
  buildMatchedSnippets,
  estimateFilePayloadSize,
  isOversizedContent,
  oversizedWarning,
  resolveCandidateDependencies,
  unreadableWarning,
  type ReadCandidateResult,
  type ResolvedCandidate,
  type ScoredReadResult,
} from './DesktopOutputHelpers';

export type DesktopOutputSelection = Readonly<{
  files: readonly DesktopContextFile[];
  warnings: readonly AnalysisWarning[];
}>;

type BudgetPackState = {
  accumulatedBytes: number;
  byteLimit: number;
};

export class DesktopOutputBuilder {
  constructor(
    private readonly fileContent: FileContentPort,
    private readonly skeletonExtractor: RegexSkeletonExtractor,
    private readonly dependencyScanner: DependencyScanner,
    private readonly files: ProjectFilePort
  ) {}

  async build(
    candidates: readonly CandidateFile[],
    projects: readonly Project[],
    maxFileSizeKB: number,
    mode: PackMode,
    includeDependencies?: boolean,
    tokenLimit?: number,
    autoOptimize?: boolean
  ): Promise<DesktopOutputSelection> {
    if (mode === 'matchedSnippets') {
      return buildMatchedSnippets(candidates);
    }

    const resolved = await resolveCandidateDependencies(
      candidates,
      projects,
      { fileContent: this.fileContent, dependencyScanner: this.dependencyScanner, files: this.files },
      includeDependencies
    );
    const readResults = await this.readCandidatesContent(resolved, projects, maxFileSizeKB);
    const sorted = this.scoreAndSortCandidates(readResults, autoOptimize);
    return this.packWithBudget(sorted, mode, tokenLimit, autoOptimize);
  }

  private async readCandidatesContent(
    resolved: ResolvedCandidate[],
    projects: readonly Project[],
    maxFileSizeKB: number
  ): Promise<ReadCandidateResult[]> {
    return Promise.all(resolved.map((item) => this.readSingleCandidate(item, projects, maxFileSizeKB)));
  }

  private async readSingleCandidate(
    item: ResolvedCandidate,
    projects: readonly Project[],
    maxFileSizeKB: number
  ): Promise<ReadCandidateResult> {
    const project = projects.find((p) => p.id === item.candidate.projectId);
    if (!project) return { item, content: undefined, error: 'unreadable' };
    const content = await this.fileContent.read(project, item.candidate.relativePath);
    if (content === undefined) return { item, content: undefined, error: 'unreadable' };
    if (isOversizedContent(content, maxFileSizeKB)) return { item, content, error: 'oversized' };
    return { item, content, error: undefined };
  }

  private scoreAndSortCandidates(
    readResults: ReadCandidateResult[],
    autoOptimize?: boolean
  ): ScoredReadResult[] {
    const scored = readResults.map((res) => ({
      ...res,
      score: scoreCandidate({
        reasons: res.item.candidate.reasons,
        manualPin: res.item.candidate.reasons.includes('manualPin'),
      }).score,
    }));
    if (autoOptimize) {
      scored.sort((left, right) => right.score - left.score);
    }
    return scored;
  }

  private packWithBudget(
    scored: ScoredReadResult[],
    mode: PackMode,
    tokenLimit?: number,
    autoOptimize?: boolean
  ): DesktopOutputSelection {
    const files: DesktopContextFile[] = [];
    const warnings: AnalysisWarning[] = [];
    const byteLimit = tokenLimit && autoOptimize ? tokenLimit * 4 : Number.MAX_SAFE_INTEGER;
    const state: BudgetPackState = { accumulatedBytes: 0, byteLimit };

    for (const res of scored) {
      this.processBudgetCandidate(res, mode, state, files, warnings, autoOptimize);
    }
    return { files, warnings };
  }

  private processBudgetCandidate(
    res: ScoredReadResult,
    mode: PackMode,
    state: BudgetPackState,
    files: DesktopContextFile[],
    warnings: AnalysisWarning[],
    autoOptimize?: boolean
  ): void {
    if (res.error === 'unreadable') {
      warnings.push(unreadableWarning(res.item.candidate));
      return;
    }
    if (res.error === 'oversized') {
      warnings.push(oversizedWarning(res.item.candidate));
      return;
    }
    this.packValidCandidate(res, mode, state, files, warnings, autoOptimize);
  }

  private packValidCandidate(
    res: ScoredReadResult,
    mode: PackMode,
    state: BudgetPackState,
    files: DesktopContextFile[],
    warnings: AnalysisWarning[],
    autoOptimize?: boolean
  ): void {
    const content = res.content!;
    const fullSize = estimateFilePayloadSize(res.item.candidate.relativePath, content);
    const targetMode = this.resolveTargetMode(res.item.forcedMode ?? mode, fullSize, state, autoOptimize);

    if (targetMode === 'skeleton') {
      this.packSkeletonCandidate(res.item.candidate, content, state, files, warnings, autoOptimize);
      return;
    }
    files.push({ relativePath: res.item.candidate.relativePath, content });
    state.accumulatedBytes += fullSize;
  }

  private resolveTargetMode(
    baseMode: PackMode,
    fullSize: number,
    state: BudgetPackState,
    autoOptimize?: boolean
  ): PackMode {
    if (!autoOptimize || baseMode === 'skeleton') return baseMode;
    return state.accumulatedBytes + fullSize > state.byteLimit ? 'skeleton' : baseMode;
  }

  private packSkeletonCandidate(
    candidate: CandidateFile,
    content: string,
    state: BudgetPackState,
    files: DesktopContextFile[],
    warnings: AnalysisWarning[],
    autoOptimize?: boolean
  ): void {
    const skeletonContent = this.skeletonExtractor.extract(content);
    const skeletonSize = estimateFilePayloadSize(candidate.relativePath, skeletonContent);

    if (autoOptimize && state.accumulatedBytes + skeletonSize > state.byteLimit) {
      warnings.push(budgetExcludedWarning(candidate));
      return;
    }

    files.push({ relativePath: candidate.relativePath, content: skeletonContent });
    state.accumulatedBytes += skeletonSize;
  }
}

