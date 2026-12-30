/*
 * Copyright 2026 CodePrep Contributors
 */
import { CANONICAL_COMMAND_CATALOG } from './catalog/commandCatalog';
import type { CliCommandSpec } from './catalog/cliSpec';
import { renderGlobalHelp, renderCommandHelp } from './catalog/catalogRenderer';
import { CliError, createStructuredErrorResponse, formatErrorCandidates, resolveExitCode, invalidArgument } from './errors/cliError';
import { logCliError, writeCliResult } from './io/cliOutput';
import { parseCommandLine, type ParsedCommandLine } from './parsing/commandLine';
import { COMMAND_RUNNERS, type ContainerFactory } from './routes';

import { CODEPREP_VERSION } from '../../src/shared/version';
import { createCliContainer } from './composition';

interface CliRoute {
  readonly spec: CliCommandSpec;
  readonly args: readonly string[];
  /** False when the command line names no command (`codeprep --task ...`). */
  readonly named: boolean;
  /** True when a bare text may be the task. */
  readonly positionalTask: boolean;
}

export async function dispatchCli(
  argv: readonly string[],
  containerFactory: ContainerFactory = createCliContainer
): Promise<void> {
  const isJsonMode = detectJsonMode(argv);
  try {
    if (argv.length === 0) {
      writeCliResult(renderGlobalHelp(CANONICAL_COMMAND_CATALOG));
      return;
    }
    await runRoute(resolveRoute(argv), containerFactory, isJsonMode);
  } catch (err: unknown) {
    handleDispatchError(err, isJsonMode);
  }
}

async function runRoute(route: CliRoute, containerFactory: ContainerFactory, isJsonMode: boolean): Promise<void> {
  const line = parseCommandLine(route.spec, route.args);
  const information = renderInformation(route, line, isJsonMode);
  if (information !== undefined) {
    writeCliResult(information);
    return;
  }
  if (line.error) throw line.error;
  const run = COMMAND_RUNNERS[route.spec.name];
  if (!run) throw new Error(`No handler for command: ${route.spec.name}`);
  await run({ line, args: route.args, positionalTask: route.positionalTask }, containerFactory);
}

/** --version and --help answer without running the command. */
function renderInformation(route: CliRoute, line: ParsedCommandLine, isJsonMode: boolean): string | undefined {
  if (line.values.has('--version')) return renderVersion(isJsonMode);
  if (!line.values.has('--help')) return undefined;
  return route.named ? renderCommandHelp(route.spec) : renderGlobalHelp(CANONICAL_COMMAND_CATALOG);
}

function renderVersion(isJsonMode: boolean): string {
  return isJsonMode
    ? JSON.stringify({ version: CODEPREP_VERSION }, null, 2)
    : `codeprep ${CODEPREP_VERSION}`;
}

function resolveRoute(argv: readonly string[]): CliRoute {
  const first = argv[0] ?? '';
  if (first === 'context') return resolveContextRoute(argv.slice(1));
  const spec = CANONICAL_COMMAND_CATALOG.find((c) => c.name === first);
  return spec ? namedRoute(spec, argv.slice(1)) : resolveCommandlessRoute(argv);
}

function resolveCommandlessRoute(argv: readonly string[]): CliRoute {
  const first = argv[0] ?? '';
  if (!first.startsWith('-') && !isTaskFlagTakenByNpm()) {
    throw invalidArgument(`Unknown command: ${first}. To prepare context, use --task "<task>".`);
  }
  return { spec: findSpec('context prepare'), args: argv, named: false, positionalTask: isTaskFlagTakenByNpm() };
}

function namedRoute(spec: CliCommandSpec, args: readonly string[]): CliRoute {
  return { spec, args, named: true, positionalTask: true };
}

function resolveContextRoute(args: readonly string[]): CliRoute {
  const sub = args[0];
  if (sub === 'pack' || sub === 'prepare') {
    return namedRoute(findSpec(`context ${sub}`), args.slice(1));
  }
  if (sub && !sub.startsWith('-')) {
    throw invalidArgument(`Unknown context subcommand: ${sub}`, 'codeprep context prepare --help');
  }
  return namedRoute(findSpec('context prepare'), args);
}

/** `npm run context --task "..."` can leave only the task text, with the flag kept in the environment. */
function isTaskFlagTakenByNpm(): boolean {
  return process.env.npm_config_task !== undefined || process.env.npm_config_goal !== undefined;
}

function findSpec(name: string): CliCommandSpec {
  const spec = CANONICAL_COMMAND_CATALOG.find((c) => c.name === name);
  if (!spec) throw new Error(`Command is not in the catalog: ${name}`);
  return spec;
}

function handleDispatchError(err: unknown, isJsonMode: boolean): void {
  const exitCode = resolveExitCode(err);
  if (isJsonMode) {
    const errorPayload = createStructuredErrorResponse(err);
    process.stdout.write(JSON.stringify(errorPayload, null, 2) + '\n');
  } else {
    const message = err instanceof Error ? err.message : String(err);
    logCliError(message);
    if (err instanceof CliError) formatErrorCandidates(err.candidates).forEach(logCliError);
    if (err instanceof CliError && err.suggestedAction) logCliError(`Next: ${err.suggestedAction}`);
  }
  process.exitCode = exitCode;
}

function detectJsonMode(argv: readonly string[]): boolean {
  if (argv.includes('--json') || argv.includes('--format=json')) return true;
  const fmtIdx = argv.indexOf('--format');
  if (fmtIdx !== -1 && argv[fmtIdx + 1] === 'json') return true;
  return process.env.npm_config_format === 'json';
}
