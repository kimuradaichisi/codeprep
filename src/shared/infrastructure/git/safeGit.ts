/*
 * Copyright 2026 CodePrep Contributors
 */
import { resolveExecutable } from '../process/resolveExecutable';
import { spawnProcess, type ProcessOutput } from '../process/spawnProcess';
import { trustedValue, type ConfigEntry, type ConfigOverride } from './gitConfigEntries';
import { fixedArguments, fixedOverrides, gitEnvironment } from './gitEnvironment';
import { GitInspectionFailure, readConfig, readSubmoduleConfigs, type GitQuery } from './inspectRepositories';
import { allowsLazyFetch } from './lazyFetchPolicy';
import { hasDiffCommand, repositoryOverrides } from './repositoryOverrides';

export type GitInvocation = Readonly<{ command: string; args: readonly string[]; env: NodeJS.ProcessEnv }>;

export type PreparedGit =
  | Readonly<{ ok: true; invocation: GitInvocation }>
  | Readonly<{ ok: false; output: ProcessOutput }>;

type Protection = Readonly<{ overrides: readonly ConfigOverride[]; lazyFetch: boolean }>;

// These neither convert file contents nor fire hooks, so the repository need not be inspected.
// Every other command, including ones added later, is inspected first.
const UNINSPECTED = new Set(['ls-files', 'rev-parse', 'merge-base', '--version']);
const WITH_SUBMODULES = new Set(['status', 'diff']);
const WITH_DIFF_OPTIONS = new Set(['diff', 'log', 'show']);
// These run nothing by name, so inspection only decides whether missing objects may be downloaded.
const HISTORY = new Set(['log', 'show']);
const NOTHING_FOUND: Protection = { overrides: [], lazyFetch: false };

/**
 * The only way the product starts git: commands written in the analyzed repository's git
 * configuration (fsmonitor, hooks, filters, external diff, textconv, signature verification,
 * fetch transports) do not run. No file is changed to achieve this.
 */
export const prepareGit = async (args: readonly string[], cwd: string, inspect = true): Promise<PreparedGit> => {
  const command = resolveExecutable('git', cwd);
  const fixed = fixedOverrides(command.replace(/\\/g, '/'));
  const { options, subcommand, rest } = splitArgs(args);
  try {
    const protection = inspect ? await protect(queryWith(command, fixed), options, subcommand, cwd) : NOTHING_FOUND;
    const env = gitEnvironment(process.env, [...fixed, ...protection.overrides], protection.lazyFetch);
    const hardened = [...fixedArguments(fixed), ...options, subcommand, ...diffOptions(subcommand), ...rest];
    return { ok: true, invocation: { command, args: hardened, env } };
  } catch (error) {
    if (error instanceof GitInspectionFailure) return { ok: false, output: error.output };
    throw error;
  }
};

export const runGit = async (args: readonly string[], cwd: string, signal?: AbortSignal): Promise<ProcessOutput> => {
  // History is read with downloads off first; only a failure is worth the cost of an inspection.
  if (HISTORY.has(splitArgs(args).subcommand)) {
    const output = await execute(args, cwd, false, signal);
    if (output.exitCode === 0) return output;
  }
  return execute(args, cwd, true, signal);
};

const execute = async (args: readonly string[], cwd: string, inspect: boolean, signal?: AbortSignal) => {
  const prepared = await prepareGit(args, cwd, inspect);
  if (!prepared.ok) return prepared.output;
  const { command, args: hardened, env } = prepared.invocation;
  return spawnProcess(command, hardened, { cwd, env, signal });
};

// Only "-c name=value" may precede the subcommand, so the subcommand is never misread.
// "--version" is the one option accepted in its place.
const splitArgs = (args: readonly string[]) => {
  let index = 0;
  while (args[index] === '-c') index += 2;
  const subcommand = args[index] ?? '';
  if (!subcommand || (subcommand.startsWith('-') && subcommand !== '--version')) throw new Error(`Unsupported git arguments: ${args.join(' ')}`);
  return { options: args.slice(0, index), subcommand, rest: args.slice(index + 1) };
};

const diffOptions = (subcommand: string): readonly string[] =>
  WITH_DIFF_OPTIONS.has(subcommand) ? ['--no-ext-diff', '--no-textconv'] : [];

// Calls made at the same moment share one process; nothing is kept afterwards, so edits are seen.
const running = new Map<string, Promise<ProcessOutput>>();

const queryWith = (command: string, fixed: readonly ConfigOverride[]): GitQuery => (args, cwd) => {
  const key = JSON.stringify([command, args, cwd]);
  const shared = running.get(key);
  if (shared) return shared;
  const env = gitEnvironment(process.env, fixed, false);
  const started = spawnProcess(command, [...fixedArguments(fixed), ...args], { cwd, env }).finally(() => running.delete(key));
  running.set(key, started);
  return started;
};

const protect = async (
  git: GitQuery,
  options: readonly string[],
  subcommand: string,
  cwd: string,
): Promise<Protection> => {
  if (UNINSPECTED.has(subcommand)) return NOTHING_FOUND;
  const root = await readConfig(git, options, cwd);
  const submodules = WITH_SUBMODULES.has(subcommand) ? await readSubmoduleConfigs(git, options, cwd, root) : [];
  const repositories = [root, ...submodules];
  return {
    overrides: [...repositories.flatMap(repositoryOverrides), ...submoduleDiffOverride(root, submodules)],
    lazyFetch: repositories.every(allowsLazyFetch),
  };
};

// git does not pass --no-ext-diff on to the diff it starts inside a submodule.
const submoduleDiffOverride = (
  root: readonly ConfigEntry[],
  submodules: readonly (readonly ConfigEntry[])[],
): readonly ConfigOverride[] => {
  const format = root.filter(entry => entry.key === 'diff.submodule').at(-1)?.value
    ?? trustedValue(root, 'diff.submodule');
  return format === 'diff' && submodules.some(hasDiffCommand) ? [['diff.submodule', 'log']] : [];
};
