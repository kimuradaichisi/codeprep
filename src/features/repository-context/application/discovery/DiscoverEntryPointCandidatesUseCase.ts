// src/features/repository-context/application/DiscoverEntryPointCandidatesUseCase.ts
import type { Project } from '../../domain/Project';
import type { EntryPointCandidateEvidence } from '../../domain/discovery/EntryPointCandidate';
import { extractTaskSearchTerms } from '../../domain/discovery/TaskSearchTermExtractor';
import { mergeCandidateEvidences } from '../../domain/discovery/EntryPointCandidateScorer';
import { rankCandidates, topOfBothRankings } from '../../domain/discovery/CandidateRanking';
import type {
  DiscoverEntryPointCandidatesInput,
  DiscoverEntryPointCandidatesPorts,
  DiscoverEntryPointCandidatesResult,
  EntryPointCandidateSource,
} from './entryPointCandidatePorts';
import { FilenameAndPathCandidateSource } from './FilenameAndPathCandidateSource';
import { TextCandidateSource } from './TextCandidateSource';
import { HeadingCandidateSource } from './HeadingCandidateSource';
import { SymbolCandidateSource } from './SymbolCandidateSource';
import { rankFullText } from './rankFullText';
import { RipgrepWarningCollector } from '../search/RipgrepWarningCollector';
import type { RipgrepPort } from '../ports';

export class DiscoverEntryPointCandidatesUseCase {
  constructor(private readonly ports: DiscoverEntryPointCandidatesPorts) {}

  async execute(input: DiscoverEntryPointCandidatesInput): Promise<DiscoverEntryPointCandidatesResult> {
    const trimmedTask = input.task.trim();
    if (!trimmedTask) return { candidates: [], terms: [], warnings: [], topOfBothRankings: [] };

    const terms = extractTaskSearchTerms(trimmedTask);
    const projects = await this.ports.projects.getByIds(input.projectIds ?? []);
    if (projects.length === 0) return { candidates: [], terms, warnings: [], topOfBothRankings: [] };

    const collector = this.ports.ripgrep ? new RipgrepWarningCollector(this.ports.ripgrep) : undefined;
    const sources = this.createSources(collector);
    const [evidences, fullText] = await Promise.all([
      this.collectAllEvidences(projects, sources, terms, trimmedTask, input.manualPinnedPaths),
      rankFullText(this.ports, projects, trimmedTask),
    ]);
    const merged = mergeCandidateEvidences(evidences, input.customWeights);
    const filtered = rankCandidates(merged, {
      task: trimmedTask,
      limit: input.maxCandidates ?? 20,
      fullText,
      customWeights: input.customWeights,
    });

    // The searches run at the same time: sorted, so that the order does not depend on which failed first.
    const warnings = [...(collector?.warnings() ?? [])].sort((a, b) => a.kind.localeCompare(b.kind));
    return { candidates: filtered, terms, warnings, topOfBothRankings: topOfBothRankings(merged, fullText) };
  }

  private createSources(ripgrep: RipgrepPort | undefined): readonly EntryPointCandidateSource[] {
    return [
      new FilenameAndPathCandidateSource(this.ports.files),
      new TextCandidateSource(ripgrep),
      new HeadingCandidateSource(this.ports.files, this.ports.fileContent),
      new SymbolCandidateSource(ripgrep),
      ...(this.ports.customSources ?? []),
    ];
  }

  private async collectAllEvidences(
    projects: readonly Project[],
    sources: readonly EntryPointCandidateSource[],
    terms: readonly string[],
    task: string,
    manualPins?: readonly string[]
  ): Promise<readonly EntryPointCandidateEvidence[]> {
    const evidences: EntryPointCandidateEvidence[] = [];
    this.appendManualPins(projects, manualPins, evidences);
    await this.collectFromProjects(projects, sources, terms, task, evidences);
    return evidences;
  }

  // The sources of a project run at the same time; their evidence is joined in the order of the sources.
  private async collectFromProjects(
    projects: readonly Project[],
    sources: readonly EntryPointCandidateSource[],
    terms: readonly string[],
    task: string,
    out: EntryPointCandidateEvidence[]
  ): Promise<void> {
    for (const project of projects) {
      const found = await Promise.all(sources.map((source) => this.safeDiscover(source, project, terms, task)));
      out.push(...found.flat());
    }
  }

  private appendManualPins(
    projects: readonly Project[],
    pins: readonly string[] | undefined,
    out: EntryPointCandidateEvidence[]
  ): void {
    if (!pins || pins.length === 0) return;
    for (const project of projects) {
      for (const pin of pins) {
        out.push({ projectId: project.id, relativePath: pin, reason: 'manualPin' });
      }
    }
  }

  private async safeDiscover(
    source: EntryPointCandidateSource,
    project: Project,
    terms: readonly string[],
    task: string
  ): Promise<readonly EntryPointCandidateEvidence[]> {
    try {
      return await source.discover(project, terms, task);
    } catch {
      // Partial failure is tolerated
      return [];
    }
  }
}
