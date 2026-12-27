// src/features/repository-context/application/PrepareTaskContextUseCase.ts
import type { Project } from '../../domain/Project';
import type { DiscoverEntryPointCandidatesUseCase } from '../discovery/DiscoverEntryPointCandidatesUseCase';
import type { EnrichEntryPointCandidatesUseCase } from '../discovery/EnrichEntryPointCandidatesUseCase';
import type { BuildTaskContextUseCase } from './BuildTaskContextUseCase';
import type { AnalysisWarning, ContextFormatterPort, DesktopContextFile, FileContentPort } from '../ports';
import type { ContextConfidence } from '../../domain/discovery/ContextConfidence';
import { evaluateContextConfidence } from '../../domain/discovery/ContextConfidenceEvaluator';
import { isSearchUnavailable, toPublicWarnings } from '../contract/searchWarnings';
import type { EntryPointCandidate } from '../../domain/discovery/EntryPointCandidate';
import { limitKeepingPinned } from '../../domain/discovery/EntryPointCandidateScorer';
import { resolveAutoPackDecisionWithin, type AutoPackDecision } from '../../domain/discovery/AutoPackDecision';
import type { EnrichedEntryPointCandidate } from '../../domain/discovery/CandidateEvidence';
import type { ContextManifest } from '../../domain/context-pack/ContextManifest';

export type PrepareContextQuery = Readonly<{
  task: string;
  maxCandidates?: number;
  enrichTopN?: number;
  tokenLimit?: number;
  /** Files the caller knows to be relevant. They are always among the candidates. */
  manualPinnedPaths?: readonly string[];
}>;

export type TaskContextPack = Readonly<{
  manifest: ContextManifest;
  content: string;
  warnings: readonly string[];
}>;

export type PrepareContextResult = Readonly<{
  task: string;
  candidates: readonly EnrichedEntryPointCandidate[];
  confidence: ContextConfidence;
  decision: AutoPackDecision;
  contextPack?: TaskContextPack;
  /** Search warnings with public codes. Pack warnings stay in `contextPack.warnings`. */
  warnings: readonly string[];
}>;

export type PrepareTaskContextPorts = Readonly<{
  project: Project;
  discoverUseCase: DiscoverEntryPointCandidatesUseCase;
  enrichUseCase: EnrichEntryPointCandidatesUseCase;
  buildContextUseCase: BuildTaskContextUseCase;
  fileContentPort: FileContentPort;
  formatter: ContextFormatterPort;
}>;

const DEFAULT_MAX_CANDIDATES = 10;

export class PrepareTaskContextUseCase {
  constructor(private readonly ports: PrepareTaskContextPorts) {}

  async execute(query: PrepareContextQuery): Promise<PrepareContextResult> {
    const { evaluated, candidates, searchWarnings } = await this.discoverAndEnrich(query);
    const confidence = evaluateContextConfidence({ candidates: evaluated, searchUnavailable: isSearchUnavailable(searchWarnings) });
    const decision = resolveAutoPackDecisionWithin(confidence, evaluated, candidates);
    const contextPack = decision.decision === 'AUTO_FAST_PACK'
      ? await this.buildFastPack(query.task, decision.autoSelectedEntryPoints, query.tokenLimit)
      : undefined;

    const warnings = toPublicWarnings(searchWarnings);
    return Object.freeze({ task: query.task, candidates, confidence, decision, contextPack, warnings });
  }

  /**
   * Confidence is judged on at least the default number of candidates: a smaller
   * `maxCandidates` only shortens the returned list and must not hide competitors.
   */
  private async discoverAndEnrich(q: PrepareContextQuery): Promise<{
    evaluated: readonly EnrichedEntryPointCandidate[];
    candidates: readonly EnrichedEntryPointCandidate[];
    searchWarnings: readonly AnalysisWarning[];
  }> {
    const limit = q.maxCandidates ?? DEFAULT_MAX_CANDIDATES;
    const { found, warnings } = await this.discover(q, Math.max(limit, DEFAULT_MAX_CANDIDATES));
    const evaluated = await this.enrich(q, found);
    const candidates = await this.enrichReturned(q, limit, found, evaluated);
    return { evaluated, candidates, searchWarnings: warnings };
  }

  private async discover(q: PrepareContextQuery, limit: number) {
    const pins = q.manualPinnedPaths ?? [];
    const result = await this.ports.discoverUseCase.execute({
      task: q.task,
      projectIds: [this.ports.project.id],
      maxCandidates: pins.length > 0 ? Number.MAX_SAFE_INTEGER : limit,
      manualPinnedPaths: q.manualPinnedPaths,
    });
    const found = pins.length > 0 ? limitKeepingPinned(result.candidates, limit) : result.candidates;
    return { found, warnings: result.warnings };
  }

  private enrich(q: PrepareContextQuery, found: readonly EntryPointCandidate[]) {
    const projectIds = [this.ports.project.id];
    const options = { enrichTopN: q.enrichTopN ?? 5 };
    return this.ports.enrichUseCase.execute({ task: q.task, projectIds, candidates: found, options });
  }

  private async enrichReturned(
    q: PrepareContextQuery,
    limit: number,
    found: readonly EntryPointCandidate[],
    evaluated: readonly EnrichedEntryPointCandidate[]
  ): Promise<readonly EnrichedEntryPointCandidate[]> {
    if (found.length <= limit) return evaluated;
    const returned = limitKeepingPinned(found, limit);
    const isPrefix = returned.every((c, i) => c.relativePath === found[i]?.relativePath);
    // A pinned file moved up: enrich again so that it is treated by its returned position.
    return isPrefix ? evaluated.slice(0, returned.length) : this.enrich(q, returned);
  }

  private async loadFiles(paths: readonly string[]): Promise<DesktopContextFile[]> {
    const files: DesktopContextFile[] = [];
    for (const rel of paths) {
      const content = await this.ports.fileContentPort.read(this.ports.project, rel);
      if (content !== undefined) files.push({ relativePath: rel, content });
    }
    return files;
  }

  private async buildFastPack(task: string, entryPoints: readonly string[], tokenLimit?: number): Promise<TaskContextPack> {
    const buildRes = await this.ports.buildContextUseCase.execute({
      taskContext: { projectId: this.ports.project.id, task, entryPoints },
      tokenLimit: tokenLimit ?? 40000,
      strategy: 'fast',
    });
    const paths = buildRes.manifest.entries.map((e) => e.relativePath);
    const files = await this.loadFiles(paths);
    const header = createCompletePackHeader(paths);
    const body = this.ports.formatter.format({ format: 'markdown', files });
    return Object.freeze({
      manifest: buildRes.manifest,
      content: header + body,
      warnings: buildRes.warnings.map((w) => w.message),
    });
  }
}

function createCompletePackHeader(paths: readonly string[]): string {
  const list = paths.map((p) => `- \`${p}\``).join('\n');
  return `<!-- CODEPREP_FAST_PACK_START -->\n> [!IMPORTANT]\n> **Context Confidence: HIGH** (Auto Fast Pack Generated)\n> Included files:\n${list}\n> Directly start implementation. Additional manual Read/Grep on these files is not required.\n\n`;
}
