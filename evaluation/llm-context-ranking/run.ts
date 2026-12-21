/*
 * Copyright 2026 CodePrep Contributors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as fs from 'fs';
import * as path from 'path';
import type { CandidateRanker } from './CandidateRanker';
import { normalizeRawInputs } from './CandidateSnapshot';
import { DeterministicRanker } from './DeterministicRanker';
import { evaluateRanking, type ComprehensiveEvaluation } from './EvaluationMetrics';
import { GeminiRanker } from './GeminiRanker';
import { OllamaRanker } from './OllamaRanker';
import type { RawImpactJson, RawInspectJson, RawRelatedJson } from './RawInputTypes';
import { generateMarkdownReport } from './ReportGenerator';
import type { CandidateSnapshot, GoldEvaluationSet, ProviderId, RankConfig, RankResult } from './types';

interface ParsedCliArgs {
  readonly provider: ProviderId | 'all';
  readonly model?: string;
  readonly task: string;
  readonly inspectPath: string;
  readonly relatedPath: string;
  readonly impactPath: string;
  readonly goldPath?: string;
  readonly outputDir: string;
  readonly allowPaid: boolean;
  readonly timeoutMs: number;
}

function parseCliArgs(args: readonly string[]): ParsedCliArgs {
  let provider: ProviderId | 'all' = 'ollama';
  let model: string | undefined;
  let task = 'Assess context ranking quality';
  let inspectPath = '';
  let relatedPath = '';
  let impactPath = '';
  let goldPath: string | undefined;
  let outputDir = './codeprep-eval-output';
  let allowPaid = false;
  let timeoutMs = 180000;

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--provider' && args[i + 1]) provider = args[++i] as ProviderId | 'all';
    else if (a === '--model' && args[i + 1]) model = args[++i];
    else if (a === '--task' && args[i + 1]) task = args[++i];
    else if (a === '--inspect' && args[i + 1]) inspectPath = args[++i];
    else if (a === '--related' && args[i + 1]) relatedPath = args[++i];
    else if (a === '--impact' && args[i + 1]) impactPath = args[++i];
    else if (a === '--gold' && args[i + 1]) goldPath = args[++i];
    else if (a === '--output' && args[i + 1]) outputDir = args[++i];
    else if (a === '--allow-paid') allowPaid = true;
    else if (a === '--timeout' && args[i + 1]) timeoutMs = Number(args[++i]);
  }

  if (!inspectPath || !relatedPath || !impactPath) {
    throw new Error('Usage: run.ts --inspect <path> --related <path> --impact <path> [--output <dir>]');
  }
  return { provider, model, task, inspectPath, relatedPath, impactPath, goldPath, outputDir, allowPaid, timeoutMs };
}

function loadJsonFile<T>(filePath: string): T {
  const content = fs.readFileSync(path.resolve(filePath), 'utf-8');
  return JSON.parse(content) as T;
}

function instantiateRankers(
  provider: ProviderId | 'all',
  optModel?: string,
): readonly { readonly id: ProviderId; readonly ranker: CandidateRanker; readonly model: string }[] {
  const det = { id: 'deterministic' as const, ranker: new DeterministicRanker(), model: 'baseline' };
  const ollama = {
    id: 'ollama' as const,
    ranker: new OllamaRanker(),
    model: optModel ?? 'ornith-1.5-agent:9b',
  };
  const gemini = {
    id: 'gemini' as const,
    ranker: new GeminiRanker(),
    model: optModel ?? 'gemini-2.5-flash',
  };

  if (provider === 'deterministic') return [det];
  if (provider === 'ollama') return [det, ollama];
  if (provider === 'gemini') return [det, gemini];
  return [det, ollama, gemini];
}

async function executeEvaluation(
  rankerDef: { readonly id: ProviderId; readonly ranker: CandidateRanker; readonly model: string },
  snapshot: CandidateSnapshot,
  args: ParsedCliArgs,
  gold?: GoldEvaluationSet,
): Promise<{ result: RankResult; evaluation: ComprehensiveEvaluation }> {
  const config: RankConfig = {
    provider: rankerDef.id,
    model: rankerDef.model,
    timeoutMs: args.timeoutMs,
    temperature: 0,
    maxOutputTokens: 2048,
    allowPaid: args.allowPaid,
  };
  const result = await rankerDef.ranker.rank(snapshot, config);
  const evaluation = evaluateRanking(result, snapshot, gold);
  return { result, evaluation };
}

export async function runContextRankingPoc(rawArgs: readonly string[]): Promise<void> {
  const args = parseCliArgs(rawArgs);
  const inspect = loadJsonFile<RawInspectJson>(args.inspectPath);
  const related = loadJsonFile<RawRelatedJson>(args.relatedPath);
  const impact = loadJsonFile<RawImpactJson>(args.impactPath);
  const gold = args.goldPath ? loadJsonFile<GoldEvaluationSet>(args.goldPath) : undefined;

  const normalized = normalizeRawInputs({
    taskId: 'poc-ranking-task',
    task: args.task,
    repoRevision: 'HEAD',
    codeprepVersion: '0.8.28',
    inspect,
    related,
    impact,
  });

  fs.mkdirSync(path.resolve(args.outputDir), { recursive: true });
  fs.writeFileSync(
    path.join(args.outputDir, 'snapshot.json'),
    JSON.stringify(normalized.snapshot, null, 2),
  );

  const rankers = instantiateRankers(args.provider, args.model);
  const evaluations: ComprehensiveEvaluation[] = [];

  for (const r of rankers) {
    const { result, evaluation } = await executeEvaluation(r, normalized.snapshot, args, gold);
    evaluations.push(evaluation);
    const fileName = r.id === 'deterministic' ? 'baseline.json' : `${r.id}-result.json`;
    fs.writeFileSync(path.join(args.outputDir, fileName), JSON.stringify(result, null, 2));
  }

  fs.writeFileSync(
    path.join(args.outputDir, 'comparison.json'),
    JSON.stringify(evaluations, null, 2),
  );

  const report = generateMarkdownReport({
    snapshot: normalized.snapshot,
    evaluations,
    truncatedCount: normalized.truncatedCandidatesCount,
  });
  fs.writeFileSync(path.join(args.outputDir, 'report.md'), report, 'utf-8');

  process.stdout.write(`Evaluation completed. Artifacts saved to: ${args.outputDir}\n`);
}

if (require.main === module) {
  runContextRankingPoc(process.argv.slice(2)).catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[ContextRankingPoC:Error] ${msg}\n`);
    process.exit(1);
  });
}
