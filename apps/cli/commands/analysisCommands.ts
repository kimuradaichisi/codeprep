/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { AnalysisTargetType, RelationDirection } from '../../../src/features/repository-context/application/analysis';
import { TargetResolutionError } from '../../../src/features/repository-context/application/analysis';
import { createCliContainer } from '../composition';
import { CliError, CLI_EXIT_CODES, type CliExitCodeValue } from '../errors/cliError';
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
  '--target', '-t', '--direction', '--depth', '--limit', '--file',
]);

function extractPositionalArgs(argv: readonly string[]): string[] {
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a) continue;
    if (KNOWN_OPTION_FLAGS.has(a)) {
      i++;
      continue;
    }
    if (a.startsWith('-')) continue;
    positional.push(a);
  }
  return positional;
}

function parseTargetOptions(argv: readonly string[]): { explicitType?: AnalysisTargetType; explicitTarget?: string; file?: string } {
  let explicitType: AnalysisTargetType | undefined;
  let explicitTarget: string | undefined;
  let file: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--type' && argv[i + 1]) explicitType = argv[i + 1] === 'symbol' ? 'symbol' : 'file';
    if ((a === '--target' || a === '-t') && argv[i + 1]) explicitTarget = argv[i + 1];
    if (a === '--file' && argv[i + 1]) file = argv[i + 1];
  }
  return { explicitType, explicitTarget, file };
}

function parseAnalysisTarget(argv: readonly string[]): { targetType: AnalysisTargetType; target: string; file?: string } {
  const positional = extractPositionalArgs(argv);
  const { explicitType, explicitTarget, file } = parseTargetOptions(argv);
  const posType = (positional[0] === 'file' || positional[0] === 'symbol') ? positional[0] : undefined;
  const targetType = explicitType ?? posType ?? 'file';
  const posTarget = posType ? positional[1] : positional[0];
  const target = explicitTarget ?? posTarget ?? '';

  if (!target) {
    throw new CliError({
      message: 'Target identifier is required (e.g., `codeprep inspect <target> [--type file|symbol]`).',
      errorCode: 'INVALID_ARGUMENTS',
      exitCode: CLI_EXIT_CODES.INVALID_ARGUMENTS,
      suggestedAction: 'Run `codeprep commands --json` for usage instructions.',
    });
  }
  return { targetType, target, file };
}

const RESOLUTION_EXIT_CODES: Readonly<Record<TargetResolutionError['code'], CliExitCodeValue>> = {
  TARGET_NOT_FOUND: CLI_EXIT_CODES.ENTITY_NOT_FOUND,
  AMBIGUOUS_SYMBOL: CLI_EXIT_CODES.INVALID_ARGUMENTS,
  UNSUPPORTED_TARGET_TYPE: CLI_EXIT_CODES.INVALID_ARGUMENTS,
  SEARCH_UNAVAILABLE: CLI_EXIT_CODES.UNEXPECTED_FAILURE,
};

function handleAnalysisError(err: unknown): never {
  if (err instanceof TargetResolutionError) {
    throw new CliError({
      message: err.message,
      errorCode: err.code,
      exitCode: RESOLUTION_EXIT_CODES[err.code],
      suggestedAction: err.suggestedAction,
    });
  }
  throw err;
}

export async function runInspectCommand(
  args: AnalysisCommandArgs,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<unknown> {
  const { targetType, target, file } = parseAnalysisTarget(args.argv);
  const ws = args.workspace ?? process.cwd();
  logCliProgress(`Inspecting ${targetType}: "${target}" in ${ws}`, args.quiet);
  const container = containerFactory(ws);
  try {
    const result = await container.inspectUseCase.execute({ targetType, target, file, workspace: ws });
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
  const { targetType, target, file } = parseAnalysisTarget(args.argv);
  const { direction, depth, limit } = parseRelatedOptions(args.argv);
  const ws = args.workspace ?? process.cwd();
  logCliProgress(`Finding related for ${targetType}: "${target}" in ${ws}`, args.quiet);
  const container = containerFactory(ws);
  try {
    const result = await container.relatedUseCase.execute({ targetType, target, file, direction, depth, limit, workspace: ws });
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
  const { targetType, target, file } = parseAnalysisTarget(args.argv);
  const { limit } = parseImpactOptions(args.argv);
  const ws = args.workspace ?? process.cwd();
  logCliProgress(`Analyzing impact for ${targetType}: "${target}" in ${ws}`, args.quiet);
  const container = containerFactory(ws);
  try {
    const result = await container.impactUseCase.execute({ targetType, target, file, limit, workspace: ws });
    const outputText = JSON.stringify(result, null, 2);
    writeCliResult(outputText, { output: args.output, quiet: args.quiet });
    return result;
  } catch (err) {
    handleAnalysisError(err);
  }
}
