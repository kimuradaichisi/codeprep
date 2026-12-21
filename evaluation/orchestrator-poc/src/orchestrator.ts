// evaluation/orchestrator-poc/src/orchestrator.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { CanonicalCandidateDto } from '../../../src/features/repository-context/application/contract/CanonicalResultModel';
import { extractSymbolSnippet } from './snippetExtractor';
import type {
  EvaluationScenario,
  OrchestratorClassification,
  OrchestratorCandidateItem,
  LoadedFileContent,
  OrchestratorProjection,
  OrchestratorMode,
} from './types';

const TRUNCATION_MARKER = '\n\n/* [TRUNCATED DUE TO TOKEN BUDGET] */';

export function estimateTokens(chars: number): number {
  return Math.ceil(chars / 4);
}

export function classifyCandidate(reasons: readonly string[]): OrchestratorClassification {
  if (reasons.some((r) => r.startsWith('indirect:'))) return 'indirect';
  if (reasons.some((r) => r.includes('import') || r.includes('reexport') || r.includes('test') || r.includes('call'))) return 'direct';
  if (reasons.some((r) => r.includes('mention'))) return 'mention';
  return 'unresolved';
}

export function validateSafePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\')) return false;
  const segments = path.replace(/\\/g, '/').split('/');
  return !segments.some((s) => s === '..' || s === '');
}

export class ThinContextOrchestrator {
  constructor(private readonly container: RepositoryContextContainer) {}

  async execute(
    scenario: EvaluationScenario,
    gitCommit: string,
    mode: OrchestratorMode = 'c1_balanced'
  ): Promise<OrchestratorProjection> {
    const t0 = Date.now();
    const warnings: string[] = [];
    const rawCandidates = await this.resolveFactCandidates(scenario);
    const candidateItems = this.buildCandidateItems(rawCandidates, scenario, mode);

    const baseProj = this.createBaseProjection(scenario, gitCommit, candidateItems, mode, warnings);
    const baseChars = JSON.stringify(baseProj).length;
    const maxChars = scenario.limits.maxTokens * 4;

    const contents = mode === 'c0_greedy'
      ? await this.loadGreedyContents(candidateItems, maxChars - baseChars, warnings)
      : await this.loadBalancedContents(candidateItems, scenario, maxChars - baseChars, warnings);

    const elapsedMs = Date.now() - t0;
    return this.assembleFinalProjection(baseProj, contents, scenario.limits.maxTokens, elapsedMs);
  }

  private async resolveFactCandidates(scenario: EvaluationScenario): Promise<readonly CanonicalCandidateDto[]> {
    if (!scenario.anchor || scenario.intent !== 'impact') return [];
    const res = await this.container.impactUseCase.execute({
      targetType: scenario.anchor.targetType,
      target: scenario.anchor.target,
      file: scenario.anchor.file,
      limit: scenario.limits.maxCandidates,
    });
    return res.impactCandidates;
  }

  private buildCandidateItems(
    rawCandidates: readonly CanonicalCandidateDto[],
    scenario: EvaluationScenario,
    mode: OrchestratorMode
  ): readonly OrchestratorCandidateItem[] {
    const maxFiles = scenario.limits.maxFiles;
    let selectedCount = 0;

    return rawCandidates.map((c, idx) => {
      const rank = idx + 1;
      const classification = classifyCandidate(c.reasons);
      const isSafe = validateSafePath(c.path);
      const isAnchor = Boolean(scenario.anchor && c.path === scenario.anchor.file);
      const canSelect = Boolean(isSafe && c.score >= 40 && (selectedCount < maxFiles || isAnchor));

      if (canSelect) selectedCount++;
      return {
        path: c.path.replace(/\\/g, '/'),
        rank,
        score: c.score,
        role: typeof c.role === 'string' ? c.role : undefined,
        reasons: c.reasons,
        source: typeof c.source === 'string' ? c.source : 'deterministic',
        evidence: c.evidence,
        classification,
        selectedForContent: canSelect,
        selectionReason: canSelect ? `selected for ${mode}` : (c.score < 40 ? 'low score' : 'exceeds maxFiles'),
      };
    });
  }

  private createBaseProjection(
    scenario: EvaluationScenario,
    commit: string,
    candidates: readonly OrchestratorCandidateItem[],
    mode: OrchestratorMode,
    warnings: readonly string[]
  ): OrchestratorProjection {
    return {
      scenarioId: scenario.id,
      repositoryCommit: commit,
      task: scenario.task,
      anchor: scenario.anchor,
      intent: scenario.intent,
      mode,
      candidates,
      contents: [],
      warnings,
      limits: scenario.limits,
      elapsedMs: 0,
      candidateCount: candidates.length,
      selectedFileCount: 0,
      metadataEstimatedTokens: 0,
      contentEstimatedTokens: 0,
      totalEstimatedTokens: 0,
    };
  }

  private async loadGreedyContents(
    candidates: readonly OrchestratorCandidateItem[],
    availableChars: number,
    warnings: string[]
  ): Promise<readonly LoadedFileContent[]> {
    const loaded: LoadedFileContent[] = [];
    let budgetChars = availableChars;

    for (const c of candidates) {
      if (!c.selectedForContent) continue;
      if (budgetChars <= TRUNCATION_MARKER.length + 80) break;

      const text = await this.container.fileContentPort.read(this.container.project, c.path);
      if (text === undefined) {
        warnings.push(`File unreadable: ${c.path}`);
        continue;
      }
      const item = this.truncateFullFile(c.path, text, budgetChars);
      budgetChars -= (item.length + 80);
      loaded.push(item);
    }
    return loaded;
  }

  private truncateFullFile(path: string, text: string, budgetChars: number): LoadedFileContent {
    const allowed = Math.max(0, budgetChars - 80);
    if (text.length <= allowed) {
      return { path, length: text.length, estimatedTokens: estimateTokens(text.length), truncated: false, content: text };
    }
    const sliceLen = Math.max(0, allowed - TRUNCATION_MARKER.length);
    const content = text.slice(0, sliceLen) + TRUNCATION_MARKER;
    return { path, length: content.length, estimatedTokens: estimateTokens(content.length), truncated: true, content };
  }

  private async loadBalancedContents(
    candidates: readonly OrchestratorCandidateItem[],
    scenario: EvaluationScenario,
    availableChars: number,
    warnings: string[]
  ): Promise<readonly LoadedFileContent[]> {
    const targetSymbol = scenario.anchor?.target ?? '';
    const selected = this.prioritizeBalancedCandidates(candidates, scenario.limits.maxFiles, scenario.anchor?.file);
    const loaded: LoadedFileContent[] = [];
    let budgetChars = availableChars;

    for (const item of selected) {
      if (budgetChars <= TRUNCATION_MARKER.length + 20) break;
      const text = await this.container.fileContentPort.read(this.container.project, item.candidate.path);
      if (text === undefined) {
        warnings.push(`File unreadable: ${item.candidate.path}`);
        continue;
      }
      const snippetRes = extractSymbolSnippet(text, targetSymbol, 35);
      const contentItem = this.createSnippetItem(item.candidate.path, snippetRes, item.category, budgetChars);
      budgetChars -= (contentItem.length + 80);
      loaded.push(contentItem);
    }
    return loaded;
  }

  private prioritizeBalancedCandidates(
    candidates: readonly OrchestratorCandidateItem[],
    maxFiles: number,
    anchorFile?: string
  ): { candidate: OrchestratorCandidateItem; category: 'target' | 'direct_consumer' | 'indirect_consumer' | 'test' | 'other' }[] {
    const list = candidates.filter((c) => c.selectedForContent);
    const result: { candidate: OrchestratorCandidateItem; category: any }[] = [];

    // 1. Anchor
    const anchor = list.find((c) => c.path === anchorFile);
    if (anchor) result.push({ candidate: anchor, category: 'target' });

    // 2. Direct consumers (non-test)
    list.filter((c) => c.path !== anchorFile && c.classification === 'direct' && c.role !== 'TEST')
      .slice(0, 3).forEach((c) => result.push({ candidate: c, category: 'direct_consumer' }));

    // 3. Indirect consumers
    list.filter((c) => c.classification === 'indirect')
      .slice(0, 3).forEach((c) => result.push({ candidate: c, category: 'indirect_consumer' }));

    // 4. Tests
    list.filter((c) => c.role === 'TEST')
      .slice(0, 2).forEach((c) => result.push({ candidate: c, category: 'test' }));

    return result.slice(0, maxFiles);
  }

  private createSnippetItem(
    path: string,
    snip: { snippet: string; startLine: number; endLine: number; snippetLines: number; isExcerpt: boolean },
    category: any,
    budgetChars: number
  ): LoadedFileContent {
    const maxChars = Math.max(0, budgetChars - 80);
    const text = snip.snippet.length > maxChars
      ? snip.snippet.slice(0, Math.max(0, maxChars - TRUNCATION_MARKER.length)) + TRUNCATION_MARKER
      : snip.snippet;

    return {
      path,
      length: text.length,
      estimatedTokens: estimateTokens(text.length),
      startLine: snip.startLine,
      endLine: snip.endLine,
      snippetLines: snip.snippetLines,
      isExcerpt: snip.isExcerpt,
      selectionCategory: category,
      truncated: text.length < snip.snippet.length,
      content: text,
    };
  }

  private assembleFinalProjection(
    base: OrchestratorProjection,
    contents: readonly LoadedFileContent[],
    maxTokens: number,
    elapsedMs: number
  ): OrchestratorProjection {
    let finalContents = [...contents];
    let result = this.buildResult(base, finalContents, elapsedMs);

    while (estimateTokens(JSON.stringify(result).length) > maxTokens && finalContents.length > 0) {
      finalContents = this.trimLastContent(finalContents, maxTokens, base, elapsedMs);
      result = this.buildResult(base, finalContents, elapsedMs);
    }
    return result;
  }

  private trimLastContent(
    contents: LoadedFileContent[],
    maxTokens: number,
    base: OrchestratorProjection,
    elapsed: number
  ): LoadedFileContent[] {
    const last = contents[contents.length - 1];
    const currentTokens = estimateTokens(JSON.stringify(this.buildResult(base, contents, elapsed)).length);
    const overTokens = currentTokens - maxTokens;
    const trimChars = Math.max(10, overTokens * 4 + 20);

    if (last.content.length <= trimChars + TRUNCATION_MARKER.length) {
      return contents.slice(0, -1);
    }
    const newLen = Math.max(0, last.content.length - trimChars - TRUNCATION_MARKER.length);
    const newContent = last.content.slice(0, newLen) + TRUNCATION_MARKER;
    const trimmedLast: LoadedFileContent = {
      ...last,
      length: newContent.length,
      estimatedTokens: estimateTokens(newContent.length),
      truncated: true,
      content: newContent,
    };
    return [...contents.slice(0, -1), trimmedLast];
  }

  private buildResult(base: OrchestratorProjection, contents: readonly LoadedFileContent[], elapsedMs: number): OrchestratorProjection {
    const rawJson = JSON.stringify({ ...base, contents, elapsedMs });
    const totalTokens = estimateTokens(rawJson.length);
    const contentChars = contents.reduce((sum, c) => sum + c.length, 0);
    const contentTokens = estimateTokens(contentChars);

    return {
      ...base,
      contents,
      elapsedMs,
      selectedFileCount: contents.length,
      metadataEstimatedTokens: Math.max(0, totalTokens - contentTokens),
      contentEstimatedTokens: contentTokens,
      totalEstimatedTokens: totalTokens,
    };
  }
}
