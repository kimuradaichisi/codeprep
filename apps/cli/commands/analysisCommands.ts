/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { AnalysisTargetType, RelationDirection } from '../../../src/features/repository-context/application/analysis';
import { TargetResolutionError } from '../../../src/features/repository-context/application/analysis';
import { createCliContainer } from '../composition';
import { CliError, CLI_EXIT_CODES } from '../errors/cliError';
import { logCliProgress, writeCliResult } from '../io/cliOutput';

export interface AnalysisCommandArgs {
  readonly argv: readonly string[];
  readonly workspace?: string;
  readonly format?: string;
  readonly output?: string;
  readonly quiet?: boolean;
}

const KNOWN_OPTION_FLAGS = new Set([
  '--format', '--workspace', '-w', '--output', '-o', '--type',
  '--target', '-t', '--direction', '--depth', '--limit',
]);

function parseAnalysisTarget(argv: readonly string[]): { targetType: AnalysisTargetType; target: string } {
  let targetType: AnalysisTargetType = 'file';
  let target = '';

  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a) continue;
    if (KNOWN_OPTION_FLAGS.has(a)) {
      i++; // オプション値をスキップ
      continue;
    }
    if (a.startsWith('-')) continue;
    positional.push(a);
  }

  if (positional[0] === 'file' || positional[0] === 'symbol') {
    targetType = positional[0];
    target = positional[1] ?? '';
  } else if (positional[0]) {
    target = positional[0];
  }

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--type' && argv[i + 1]) targetType = argv[i + 1] === 'symbol' ? 'symbol' : 'file';
    if ((a === '--target' || a === '-t') && argv[i + 1]) target = argv[i + 1] ?? '';
  }

  if (!target) {
    throw new CliError({
      message: 'Target identifier is required (e.g., `codeprep inspect file <path>`).',
      errorCode: 'INVALID_ARGUMENTS',
      exitCode: CLI_EXIT_CODES.INVALID_ARGUMENTS,
      suggestedAction: 'Run `codeprep commands --json` for usage instructions.',
    });
  }
  return { targetType, target };
}

function handleAnalysisError(err: unknown): never {
  if (err instanceof TargetResolutionError) {
    const exitCode = err.code === 'TARGET_NOT_FOUND'
      ? CLI_EXIT_CODES.ENTITY_NOT_FOUND
      : CLI_EXIT_CODES.INVALID_ARGUMENTS;
    throw new CliError({
      message: err.message,
      errorCode: err.code,
      exitCode,
      suggestedAction: err.suggestedAction,
    });
  }
  throw err;
}

export async function runInspectCommand(
  args: AnalysisCommandArgs,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<unknown> {
  const { targetType, target } = parseAnalysisTarget(args.argv);
  const ws = args.workspace ?? process.cwd();
  logCliProgress(`Inspecting ${targetType}: "${target}" in ${ws}`, args.quiet);
  const container = containerFactory(ws);
  try {
    const result = await container.inspectUseCase.execute({ targetType, target, workspace: ws });
    const outputText = JSON.stringify(result, null, 2);
    writeCliResult(outputText, { output: args.output, quiet: args.quiet });
    return result;
  } catch (err) {
    handleAnalysisError(err);
  }
}

function parseRelatedOptions(argv: readonly string[]): { direction: RelationDirection; depth: number; limit: number } {
  let direction: RelationDirection = 'both';
  let depth = 1;
  let limit = 20;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--direction' && argv[i + 1]) {
      const d = argv[i + 1];
      if (d === 'outgoing' || d === 'incoming' || d === 'both') direction = d;
    }
    if (a === '--depth' && argv[i + 1]) depth = Number.parseInt(argv[i + 1] ?? '1', 10);
    if (a === '--limit' && argv[i + 1]) limit = Number.parseInt(argv[i + 1] ?? '20', 10);
  }
  return { direction, depth, limit };
}

export async function runRelatedCommand(
  args: AnalysisCommandArgs,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<unknown> {
  const { targetType, target } = parseAnalysisTarget(args.argv);
  const { direction, depth, limit } = parseRelatedOptions(args.argv);
  const ws = args.workspace ?? process.cwd();
  logCliProgress(`Finding related for ${targetType}: "${target}" in ${ws}`, args.quiet);
  const container = containerFactory(ws);
  try {
    const result = await container.relatedUseCase.execute({ targetType, target, direction, depth, limit, workspace: ws });
    const outputText = JSON.stringify(result, null, 2);
    writeCliResult(outputText, { output: args.output, quiet: args.quiet });
    return result;
  } catch (err) {
    handleAnalysisError(err);
  }
}

function parseImpactOptions(argv: readonly string[]): { limit: number } {
  let limit = 25;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--limit' && argv[i + 1]) limit = Number.parseInt(argv[i + 1] ?? '25', 10);
  }
  return { limit };
}

export async function runImpactCommand(
  args: AnalysisCommandArgs,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<unknown> {
  const { targetType, target } = parseAnalysisTarget(args.argv);
  const { limit } = parseImpactOptions(args.argv);
  const ws = args.workspace ?? process.cwd();
  logCliProgress(`Analyzing impact for ${targetType}: "${target}" in ${ws}`, args.quiet);
  const container = containerFactory(ws);
  try {
    const result = await container.impactUseCase.execute({ targetType, target, limit, workspace: ws });
    const outputText = JSON.stringify(result, null, 2);
    writeCliResult(outputText, { output: args.output, quiet: args.quiet });
    return result;
  } catch (err) {
    handleAnalysisError(err);
  }
}
