/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CliArguments } from '../argumentParser';
import type { CliCandidateDto, CliContextPackDto, CliContextResult, CliResult } from '../types';
import { createCliContainer } from '../composition';
import { formatAsMarkdown } from '../markdownFormatter';
import type { PrepareContextResult } from '../../../src/features/repository-context/application/context-pack/PrepareTaskContextUseCase';
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { EnrichedEntryPointCandidate } from '../../../src/features/repository-context/domain/discovery/CandidateEvidence';
import { writeCliResult, logCliProgress } from '../io/cliOutput';
import { toPosixPath } from '../../../src/shared/path/pathNormalization';
import { resolveCliPins } from '../pinnedFiles';
import { toCanonicalCandidates } from '../../../src/features/repository-context/application/contract/canonicalResultMapper';
import { withRequestCache } from '../../../src/shared/infrastructure/requestCache';

export async function runContextCommand(
  args: CliArguments,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<CliResult> {
  logCliProgress(`Analyzing repository for task: "${args.task}" in ${args.workspace}`, args.quiet);
  const container = containerFactory(args.workspace);

  const res = await withRequestCache(async () => container.prepareContextUseCase.execute({
    task: args.task,
    maxCandidates: args.maxFiles,
    tokenLimit: args.maxTokens,
    manualPinnedPaths: await resolveCliPins(container, args.files, args.maxFiles),
  }));
  const result = buildCliResult(args, res);
  const formatted = renderOutput(result, args.format);
  writeCliResult(formatted, { output: args.output, quiet: args.quiet });
  return result;
}

export const runContextPrepareCommand = runContextCommand;

function buildCliResult(args: CliArguments, res: PrepareContextResult): CliContextResult {
  const ws = args.workspace;
  const candidates = transformCandidates(res.candidates, ws);
  const pack: CliContextPackDto | null =
    args.pack && res.contextPack
      ? { manifest: res.contextPack.manifest, content: res.contextPack.content, warnings: res.contextPack.warnings }
      : null;

  return Object.freeze({
    schemaVersion: '1',
    task: args.task,
    workspace: toPosixPath(ws),
    result: {
      decision: res.decision.decision,
      confidence: res.confidence,
      requiresSelection: res.decision.requiresSelection,
      strategy: res.decision.strategy,
      candidates,
      contextPack: pack,
    },
    warnings: res.warnings,
  });
}

function transformCandidates(enriched: readonly EnrichedEntryPointCandidate[], ws: string): readonly CliCandidateDto[] {
  return toCanonicalCandidates(enriched, ws);
}

function renderOutput(data: CliResult, format: 'json' | 'markdown'): string {
  if (format === 'markdown') return formatAsMarkdown(data);
  return JSON.stringify(data, null, 2);
}
