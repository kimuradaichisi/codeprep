/*
 * Copyright 2026 CodePrep Contributors
 */
import * as path from 'path';
import { runCommandsCommand } from './commands/commandsCommand';
import { runStatusCommand } from './commands/statusCommand';
import { runContextPrepareCommand } from './commands/contextCommand';
import { runContextPackCommand } from './commands/contextPackCommand';
import { runInspectCommand, runRelatedCommand, runImpactCommand, type AnalysisCommandArgs } from './commands/analysisCommands';
import { parseCliArguments } from './argumentParser';
import { invalidArgument } from './errors/cliError';
import { assertWorkspaceAvailable } from './workspaceGuard';
import { optionValue, numberValue, type ParsedCommandLine } from './parsing/commandLine';
import type { AdaptiveStrategyOverride } from '../../src/features/repository-context/domain/discovery/ContextConfidence';
import type { RepositoryContextContainer } from '../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

export type ContainerFactory = (ws: string) => RepositoryContextContainer;

export interface CommandInvocation {
  readonly line: ParsedCommandLine;
  readonly args: readonly string[];
  readonly positionalTask: boolean;
}

type CommandRunner = (invocation: CommandInvocation, factory: ContainerFactory) => Promise<unknown> | void;

export const COMMAND_RUNNERS: Readonly<Record<string, CommandRunner>> = {
  commands: ({ line }) => runCommands(line),
  status: ({ line }, factory) => runStatus(line, factory),
  'context prepare': runPrepare,
  'context pack': ({ line }, factory) => runPack(line, factory),
  inspect: (invocation, factory) => runInspectCommand(analysisArgs(invocation), factory),
  related: (invocation, factory) => runRelatedCommand(analysisArgs(invocation), factory),
  impact: (invocation, factory) => runImpactCommand(analysisArgs(invocation), factory),
};

function assertNoPositionals(line: ParsedCommandLine): void {
  if (line.positionals.length > 0) {
    throw invalidArgument(`Unexpected argument: ${line.positionals.join(' ')}`);
  }
}

function runCommands(line: ParsedCommandLine): void {
  assertNoPositionals(line);
  runCommandsCommand({ json: line.values.has('--json'), format: optionValue(line, '--format') });
}

function runStatus(line: ParsedCommandLine, factory: ContainerFactory): Promise<unknown> {
  assertNoPositionals(line);
  return runStatusCommand(commonArgs(line), factory);
}

function commonArgs(line: ParsedCommandLine) {
  const workspace = optionValue(line, '--workspace');
  assertWorkspaceAvailable(path.resolve(workspace ?? process.cwd()));
  return {
    workspace,
    format: optionValue(line, '--format'),
    output: optionValue(line, '--output'),
    quiet: line.values.has('--quiet'),
  };
}

function analysisArgs({ line, args }: CommandInvocation): AnalysisCommandArgs {
  return { ...commonArgs(line), argv: args };
}

async function runPrepare({ args, positionalTask }: CommandInvocation, factory: ContainerFactory): Promise<unknown> {
  const parsed = parseCliArguments(args, process.env, { positionalTask });
  assertWorkspaceAvailable(parsed.workspace);
  return runContextPrepareCommand(parsed, factory);
}

function runPack(line: ParsedCommandLine, factory: ContainerFactory): Promise<unknown> {
  assertNoPositionals(line);
  return runContextPackCommand({
    ...commonArgs(line),
    task: optionValue(line, '--task'),
    files: line.values.get('--file') ?? [],
    tokenLimit: numberValue(line, '--token-limit'),
    strategy: optionValue(line, '--strategy') as AdaptiveStrategyOverride | undefined,
    format: optionValue(line, '--format') as 'json' | 'markdown' | undefined,
  }, factory);
}
