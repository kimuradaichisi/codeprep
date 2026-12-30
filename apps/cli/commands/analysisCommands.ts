/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { AnalysisTargetType, RelationDirection } from '../../../src/features/repository-context/application/analysis';
import { TargetResolutionError } from '../../../src/features/repository-context/application/analysis';
import { createCliContainer } from '../composition';
import { CliError, CLI_EXIT_CODES, invalidArgument, type CliExitCodeValue } from '../errors/cliError';
import { parseCommandLine, optionValue, numberValue, type ParsedCommandLine } from '../parsing/commandLine';
import { INSPECT_COMMAND_SPEC, RELATED_COMMAND_SPEC, IMPACT_COMMAND_SPEC } from '../catalog/commandCatalog';
import type { CliCommandSpec } from '../catalog/cliSpec';
import { logCliProgress, writeCliResult } from '../io/cliOutput';

export interface AnalysisCommandArgs {
  /** Arguments after the command name, as typed. */
  readonly argv: readonly string[];
  readonly workspace?: string;
  readonly format?: string;
  readonly output?: string;
  readonly quiet?: boolean;
}

interface AnalysisTarget {
  readonly targetType: AnalysisTargetType;
  readonly target: string;
  readonly file?: string;
}

function readLine(spec: CliCommandSpec, argv: readonly string[]): ParsedCommandLine {
  const line = parseCommandLine(spec, argv);
  if (line.error) throw line.error;
  return line;
}

/** Reads `<target>` or `<type> <target>`; anything that would be dropped is an error. */
function parseAnalysisTarget(line: ParsedCommandLine): AnalysisTarget {
  const { targetType, targets } = splitTargetType(line);
  const target = pickTarget(targets, optionValue(line, '--target'));
  const file = optionValue(line, '--file');
  if (file && targetType === 'file') {
    throw invalidArgument('Option --file applies only to symbol targets (--type symbol).');
  }
  return { targetType, target, file };
}

function pickTarget(positionals: readonly string[], explicitTarget?: string): string {
  const extra = positionals.slice(explicitTarget ? 0 : 1);
  if (extra.length > 0) throw invalidArgument(`Unexpected argument: ${extra.join(' ')}`);
  return requireTarget(explicitTarget ?? positionals[0]);
}

function splitTargetType(line: ParsedCommandLine): { targetType: AnalysisTargetType; targets: readonly string[] } {
  const posType = asTargetType(line.positionals[0]);
  const explicitType = asTargetType(optionValue(line, '--type'));
  assertSameType(posType, explicitType);
  const targets = posType ? line.positionals.slice(1) : line.positionals;
  return { targetType: explicitType ?? posType ?? 'file', targets };
}

function assertSameType(positional?: AnalysisTargetType, explicit?: AnalysisTargetType): void {
  if (positional && explicit && positional !== explicit) {
    throw invalidArgument(`Conflicting target types: ${positional} and --type ${explicit}.`);
  }
}

function asTargetType(value: string | undefined): AnalysisTargetType | undefined {
  return value === 'file' || value === 'symbol' ? value : undefined;
}

function requireTarget(target: string | undefined): string {
  if (target) return target;
  throw invalidArgument(
    'Target identifier is required (e.g., `codeprep inspect <target> [--type file|symbol]`).',
    'Run `codeprep commands --json` for usage instructions.'
  );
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
      candidates: err.candidates?.map((c) => ({ path: c.path, line: c.line })),
    });
  }
  throw err;
}

export async function runInspectCommand(
  args: AnalysisCommandArgs,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<unknown> {
  const line = readLine(INSPECT_COMMAND_SPEC, args.argv);
  const { targetType, target, file } = parseAnalysisTarget(line);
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

function parseRelatedOptions(line: ParsedCommandLine): { direction: RelationDirection; limit: number } {
  const direction = (optionValue(line, '--direction') ?? 'both') as RelationDirection;
  return { direction, limit: numberValue(line, '--limit') ?? 20 };
}

export async function runRelatedCommand(
  args: AnalysisCommandArgs,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<unknown> {
  const line = readLine(RELATED_COMMAND_SPEC, args.argv);
  const { targetType, target, file } = parseAnalysisTarget(line);
  const { direction, limit } = parseRelatedOptions(line);
  const ws = args.workspace ?? process.cwd();
  logCliProgress(`Finding related for ${targetType}: "${target}" in ${ws}`, args.quiet);
  const container = containerFactory(ws);
  try {
    const result = await container.relatedUseCase.execute({ targetType, target, file, direction, limit, workspace: ws });
    const outputText = JSON.stringify(result, null, 2);
    writeCliResult(outputText, { output: args.output, quiet: args.quiet });
    return result;
  } catch (err) {
    handleAnalysisError(err);
  }
}

export async function runImpactCommand(
  args: AnalysisCommandArgs,
  containerFactory: (ws: string) => RepositoryContextContainer = createCliContainer
): Promise<unknown> {
  const line = readLine(IMPACT_COMMAND_SPEC, args.argv);
  const { targetType, target, file } = parseAnalysisTarget(line);
  const limit = numberValue(line, '--limit') ?? 25;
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
