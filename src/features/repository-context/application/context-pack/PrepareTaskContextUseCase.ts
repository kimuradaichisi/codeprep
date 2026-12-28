// src/features/repository-context/application/PrepareTaskContextUseCase.ts
import type { Project } from '../../domain/Project';
import type { DiscoverEntryPointCandidatesUseCase } from '../discovery/DiscoverEntryPointCandidatesUseCase';
import type { EnrichEntryPointCandidatesUseCase } from '../discovery/EnrichEntryPointCandidatesUseCase';
import type { BuildTaskContextUseCase } from './BuildTaskContextUseCase';
import type { ContextFormatterPort, DesktopContextFile, FileContentPort } from '../ports';
import type { ContextConfidence } from '../../domain/discovery/ContextConfidence';
import { discoverJudgedCandidates } from '../discovery/discoverJudgedCandidates';
import { toPublicWarnings } from '../contract/searchWarnings';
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

export class PrepareTaskContextUseCase {
  constructor(private readonly ports: PrepareTaskContextPorts) {}

  async execute(query: PrepareContextQuery): Promise<PrepareContextResult> {
    const { project, discoverUseCase, enrichUseCase } = this.ports;
    const judged = await discoverJudgedCandidates({ projectId: project.id, discoverUseCase, enrichUseCase }, query);
    const { confidence, evaluated, candidates } = judged;
    const decision = resolveAutoPackDecisionWithin(confidence, evaluated, candidates);
    const contextPack = decision.decision === 'AUTO_FAST_PACK'
      ? await this.buildFastPack(query.task, decision.autoSelectedEntryPoints, query.tokenLimit)
      : undefined;

    const warnings = toPublicWarnings(judged.searchWarnings);
    return Object.freeze({ task: query.task, candidates, confidence, decision, contextPack, warnings });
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
