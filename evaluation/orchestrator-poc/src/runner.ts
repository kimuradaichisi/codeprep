// evaluation/orchestrator-poc/src/runner.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import * as fs from 'fs';
import * as path from 'path';
import {
  createRepositoryContextContainer,
  type RepositoryContextContainer,
} from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { EnrichedEntryPointCandidate } from '../../../src/features/repository-context/domain/discovery/CandidateEvidence';
import { ThinContextOrchestrator, estimateTokens } from './orchestrator';
import { calculateMetrics, type GoldDefinition } from './metrics';
import type {
  EvaluationScenario,
  OrchestratorProjection,
  EvaluationMetrics,
  OrchestratorCandidateItem,
  OrchestratorMode,
} from './types';

interface RunnerOptions {
  readonly outputDir: string;
  readonly codeprepCommit: string;
}

export interface ScenarioRunResult {
  readonly scenario: EvaluationScenario;
  readonly metricsA_fast: EvaluationMetrics;
  readonly metricsA_std: EvaluationMetrics;
  readonly metricsB: EvaluationMetrics;
  readonly metricsC0: EvaluationMetrics;
  readonly metricsC1: EvaluationMetrics;
  readonly projectionC0: OrchestratorProjection;
  readonly projectionC1: OrchestratorProjection;
}

export async function runScenarioEvaluation(
  scenario: EvaluationScenario,
  gold: GoldDefinition,
  options: RunnerOptions
): Promise<ScenarioRunResult> {
  const container = createRepositoryContextContainer(scenario.workspace);
  const orchestrator = new ThinContextOrchestrator(container);
  const scenarioDir = path.join(options.outputDir, scenario.id);
  if (!fs.existsSync(scenarioDir)) fs.mkdirSync(scenarioDir, { recursive: true });

  const { metricsFast, metricsStd, fastJson, stdJson } = await measureBaselineA(container, scenario, gold);
  fs.writeFileSync(path.join(scenarioDir, 'baseline-A-fast.json'), JSON.stringify(fastJson, null, 2), 'utf8');
  fs.writeFileSync(path.join(scenarioDir, 'baseline-A-standard.json'), JSON.stringify(stdJson, null, 2), 'utf8');

  const { metricsB, bJson } = await measureBaselineB(container, scenario, gold);
  fs.writeFileSync(path.join(scenarioDir, 'baseline-B-impact.json'), JSON.stringify(bJson, null, 2), 'utf8');

  const { metrics: metricsC0, projection: projectionC0 } = await measureOrchestrator(
    orchestrator, scenario, gold, options.codeprepCommit, 'c0_greedy'
  );
  fs.writeFileSync(path.join(scenarioDir, 'projection-C0-greedy.json'), JSON.stringify(projectionC0, null, 2), 'utf8');

  const { metrics: metricsC1, projection: projectionC1 } = await measureOrchestrator(
    orchestrator, scenario, gold, options.codeprepCommit, 'c1_balanced'
  );
  fs.writeFileSync(path.join(scenarioDir, 'projection-C1-balanced.json'), JSON.stringify(projectionC1, null, 2), 'utf8');

  const metricsData = {
    scenarioId: scenario.id,
    metricsA_fast: metricsFast,
    metricsA_std: metricsStd,
    metricsB,
    metricsC0,
    metricsC1,
  };
  fs.writeFileSync(path.join(scenarioDir, 'metrics.json'), JSON.stringify(metricsData, null, 2), 'utf8');
  writeEvidenceAuditMd(scenarioDir, projectionC1, scenario.anchor?.file ?? '');

  return {
    scenario,
    metricsA_fast: metricsFast,
    metricsA_std: metricsStd,
    metricsB,
    metricsC0,
    metricsC1,
    projectionC0,
    projectionC1,
  };
}

async function measureBaselineA(
  container: RepositoryContextContainer,
  scenario: EvaluationScenario,
  gold: GoldDefinition
) {
  const tFast: number[] = [];
  let fastJson: Awaited<ReturnType<typeof container.prepareContextUseCase.execute>> | undefined;
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    fastJson = await container.prepareContextUseCase.execute({ task: scenario.task, maxCandidates: scenario.limits.maxCandidates });
    tFast.push(Date.now() - t0);
  }
  const fastCandidates: OrchestratorCandidateItem[] = (fastJson?.candidates || []).map((c: EnrichedEntryPointCandidate, idx: number) => ({
    path: c.candidate.relativePath, rank: idx + 1, score: c.candidate.score || 0, reasons: c.candidate.reasons || [],
    source: 'fast', classification: 'direct' as const, selectedForContent: false, evidence: [],
  }));
  const fastTokens = estimateTokens(JSON.stringify(fastJson).length);
  const metricsFast = calculateMetrics({
    candidates: fastCandidates, gold, anchorFile: scenario.anchor?.file ?? '',
    contentBytes: 0, metadataEstimatedTokens: fastTokens, contentEstimatedTokens: 0,
    totalEstimatedTokens: fastTokens, elapsedMs: median(tFast), toolCalls: 1,
  });

  const tStd: number[] = [];
  let stdJson: Awaited<ReturnType<typeof container.prepareContextUseCase.execute>> | undefined;
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    stdJson = await container.prepareContextUseCase.execute({ task: scenario.task, maxCandidates: scenario.limits.maxCandidates });
    tStd.push(Date.now() - t0);
  }
  const stdCandidates: OrchestratorCandidateItem[] = (stdJson?.candidates || []).map((c: EnrichedEntryPointCandidate, idx: number) => ({
    path: c.candidate.relativePath, rank: idx + 1, score: c.candidate.score || 0, reasons: c.candidate.reasons || [],
    source: 'standard', classification: 'direct' as const, selectedForContent: false, evidence: [],
  }));
  const stdTokens = estimateTokens(JSON.stringify(stdJson).length);
  const metricsStd = calculateMetrics({
    candidates: stdCandidates, gold, anchorFile: scenario.anchor?.file ?? '',
    contentBytes: 0, metadataEstimatedTokens: stdTokens, contentEstimatedTokens: 0,
    totalEstimatedTokens: stdTokens, elapsedMs: median(tStd), toolCalls: 1,
  });

  return { metricsFast, metricsStd, fastJson, stdJson };
}

async function measureBaselineB(
  container: RepositoryContextContainer,
  scenario: EvaluationScenario,
  gold: GoldDefinition
) {
  if (!scenario.anchor) {
    const m = calculateMetrics({
      candidates: [], gold, anchorFile: '', contentBytes: 0, metadataEstimatedTokens: 0,
      contentEstimatedTokens: 0, totalEstimatedTokens: 0, elapsedMs: 0, toolCalls: 1,
    });
    return { metricsB: m, bJson: {} };
  }
  const tB: number[] = [];
  let bJson: Awaited<ReturnType<typeof container.impactUseCase.execute>> | undefined;
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    bJson = await container.impactUseCase.execute({
      targetType: scenario.anchor.targetType,
      target: scenario.anchor.target,
      file: scenario.anchor.file,
      limit: scenario.limits.maxCandidates,
    });
    tB.push(Date.now() - t0);
  }
  const bCandidates: OrchestratorCandidateItem[] = (bJson?.impactCandidates || []).map((c, idx: number) => ({
    path: c.path,
    rank: idx + 1,
    score: c.score,
    reasons: c.reasons,
    source: 'deterministic',
    classification: c.reasons.some((r: string) => r.startsWith('indirect:')) ? ('indirect' as const) : ('direct' as const),
    selectedForContent: false,
    evidence: c.evidence || [],
  }));
  const bTokens = estimateTokens(JSON.stringify(bJson).length);
  const metricsB = calculateMetrics({
    candidates: bCandidates, gold, anchorFile: scenario.anchor.file,
    contentBytes: 0, metadataEstimatedTokens: bTokens, contentEstimatedTokens: 0,
    totalEstimatedTokens: bTokens, elapsedMs: median(tB), toolCalls: 1,
  });
  return { metricsB, bJson };
}

async function measureOrchestrator(
  orchestrator: ThinContextOrchestrator,
  scenario: EvaluationScenario,
  gold: GoldDefinition,
  commit: string,
  mode: OrchestratorMode
) {
  const tList: number[] = [];
  let projection!: OrchestratorProjection;
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    projection = await orchestrator.execute(scenario, commit, mode);
    tList.push(Date.now() - t0);
  }

  if (projection.totalEstimatedTokens > scenario.limits.maxTokens) {
    throw new Error(`Token budget violated in scenario ${scenario.id} (${mode}): ${projection.totalEstimatedTokens} > ${scenario.limits.maxTokens}`);
  }

  const totalBytes = projection.contents.reduce((sum, c) => sum + c.length, 0);
  const snippetLinesTotal = projection.contents.reduce((sum, c) => sum + (c.snippetLines ?? 0), 0);
  const metrics = calculateMetrics({
    candidates: projection.candidates,
    packedFilePaths: projection.contents.map((c) => c.path),
    gold,
    anchorFile: scenario.anchor?.file ?? '',
    contentBytes: totalBytes,
    snippetLinesTotal,
    metadataEstimatedTokens: projection.metadataEstimatedTokens,
    contentEstimatedTokens: projection.contentEstimatedTokens,
    totalEstimatedTokens: projection.totalEstimatedTokens,
    elapsedMs: median(tList),
    toolCalls: 1,
  });
  return { metrics, projection };
}

function median(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function writeEvidenceAuditMd(scenarioDir: string, proj: OrchestratorProjection, anchorFile: string): void {
  let doc = `# Evidence Audit (${proj.scenarioId}) - Mode: ${proj.mode}\n\n`;
  doc += `- Anchor file: \`${anchorFile}\`\n`;
  doc += `- Total candidates: ${proj.candidateCount}\n`;
  doc += `- Selected for content: ${proj.selectedFileCount}\n`;
  doc += `- Metadata tokens: ${proj.metadataEstimatedTokens}, Content tokens: ${proj.contentEstimatedTokens}, Total: ${proj.totalEstimatedTokens} (Limit: ${proj.limits.maxTokens})\n\n`;
  doc += `## Extracted Content Snippets\n\n`;
  for (const c of proj.contents) {
    doc += `### \`${c.path}\` (${c.selectionCategory ?? 'content'}, Lines ${c.startLine ?? 1}-${c.endLine ?? 1}, ${c.snippetLines ?? 0} lines, ${c.estimatedTokens} est. tok)\n`;
    doc += `\`\`\`typescript\n${c.content}\n\`\`\`\n\n`;
  }
  fs.writeFileSync(path.join(scenarioDir, 'evidence-audit.md'), doc, 'utf8');
}
