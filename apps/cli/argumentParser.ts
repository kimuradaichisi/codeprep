/*
 * Copyright 2026 CodePrep Contributors
 */
import * as fs from 'fs';
import * as path from 'path';
import { CONTEXT_PREPARE_COMMAND_SPEC } from './catalog/commandCatalog';
import { RETIRED_OPTIONS } from './catalog/retiredOptions';
import { invalidArgument } from './errors/cliError';
import { parseCommandLine, optionValue, numberValue, type ParsedCommandLine } from './parsing/commandLine';
import { findOptionError, retiredError } from './parsing/optionValueValidator';

export interface CliArguments {
  readonly task: string;
  readonly workspace: string;
  readonly format: 'json' | 'markdown';
  readonly pack: boolean;
  readonly output?: string;
  readonly files?: readonly string[];
  readonly maxFiles?: number;
  readonly maxTokens?: number;
  readonly stdin?: boolean;
  readonly quiet?: boolean;
}

const TASK_SOURCES = [
  { key: 'stdin', flag: '--stdin' },
  { key: 'task', flag: '--task' },
  { key: 'taskFile', flag: '--task-file' },
  { key: 'goal', flag: '--goal' },
] as const;

export interface ParseCliOptions {
  /** False when no command was named: a bare text is then not taken as the task. */
  readonly positionalTask?: boolean;
}

interface RawOptions {
  task?: string;
  goal?: string;
  taskFile?: string;
  workspace?: string;
  format?: string;
  pack: boolean;
  output?: string;
  files: readonly string[];
  maxFiles?: number;
  maxTokens?: number;
  stdin: boolean;
  quiet: boolean;
}

export function parseCliArguments(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
  options: ParseCliOptions = {}
): CliArguments {
  const line = parseCommandLine(CONTEXT_PREPARE_COMMAND_SPEC, argv);
  if (line.error) throw line.error;
  const raw = toRawOptions(line);
  applyEnvFallback(raw, env);
  applyPositionals(line.positionals, raw, options.positionalTask ?? true);
  return toCliArguments(raw);
}

function toRawOptions(line: ParsedCommandLine): RawOptions {
  return {
    task: optionValue(line, '--task'),
    goal: optionValue(line, '--goal'),
    taskFile: optionValue(line, '--task-file'),
    workspace: optionValue(line, '--workspace'),
    format: optionValue(line, '--format'),
    pack: line.values.has('--pack'),
    output: optionValue(line, '--output'),
    files: [...(line.values.get('--file') ?? []), ...(line.values.get('--explicit-path') ?? [])],
    maxFiles: numberValue(line, '--max-files'),
    maxTokens: numberValue(line, '--max-tokens'),
    stdin: line.values.has('--stdin'),
    quiet: line.values.has('--quiet'),
  };
}

function toCliArguments(raw: RawOptions): CliArguments {
  assertSingleTaskSource(raw);
  return Object.freeze({
    task: resolveTask(raw),
    workspace: raw.workspace ? path.resolve(raw.workspace) : process.cwd(),
    format: resolveFormat(raw.format),
    pack: raw.pack,
    output: raw.output ? path.resolve(raw.output) : undefined,
    files: raw.files.length > 0 ? Object.freeze([...raw.files]) : undefined,
    maxFiles: raw.maxFiles,
    maxTokens: raw.maxTokens,
    stdin: raw.stdin,
    quiet: raw.quiet,
  });
}

/** Only one place may supply the task; a second one would be dropped silently. */
function assertSingleTaskSource(raw: RawOptions): void {
  const given = TASK_SOURCES.filter((source) => Boolean(raw[source.key])).map((source) => source.flag);
  if (given.length > 1) throw invalidArgument(`Cannot specify ${given[0]} together with ${given.slice(1).join(', ')}`);
}

function resolveTask(raw: RawOptions): string {
  const task = (raw.goal ?? raw.task ?? readTaskInput(raw) ?? '').trim();
  if (!task) {
    throw invalidArgument('Either --task or --task-file must be specified', 'codeprep context prepare --task "<task>"');
  }
  return task;
}

function readTaskInput(raw: RawOptions): string | undefined {
  if (raw.stdin) return readStdin();
  return raw.taskFile ? readTaskFile(raw.taskFile) : undefined;
}

/** Positionals also carry values that npm swallowed the flag of (Windows), so format words are recognized. */
function applyPositionals(positionals: readonly string[], opt: RawOptions, positionalTask: boolean): void {
  const remaining = positionals.filter((item) => !takeKeyword(item, opt));
  if (remaining.length === 0) return;
  const hasTask = TASK_SOURCES.some((source) => Boolean(opt[source.key]));
  if (hasTask || !positionalTask) {
    throw invalidArgument(`Unexpected argument: ${remaining.join(' ')}. Commands come first; pass the task with --task.`);
  }
  opt.task = remaining.join(' ');
}

/** True when the word stands for an option rather than for task text. */
function takeKeyword(item: string, opt: RawOptions): boolean {
  if (['standard', 'fast'].includes(item)) throw retiredStrategy(item);
  if (opt.format || !['json', 'markdown'].includes(item)) return false;
  opt.format = item;
  return true;
}

function retiredStrategy(word: string) {
  const retired = RETIRED_OPTIONS['context prepare']?.find((r) => r.name === '--strategy');
  return retiredError(`--strategy (positional "${word}")`, retired?.replacement ?? '');
}

function applyEnvFallback(opt: RawOptions, env: NodeJS.ProcessEnv): void {
  applyEnvTask(opt, env);
  applyEnvStrings(opt, env);
  applyEnvFlags(opt, env);
  opt.maxFiles ??= envNumber('--max-files', env.npm_config_max_files);
  opt.maxTokens ??= envNumber('--max-tokens', env.npm_config_max_tokens);
}

function applyEnvStrings(opt: RawOptions, env: NodeJS.ProcessEnv): void {
  opt.workspace ??= envValue(env.npm_config_workspace);
  opt.output ??= envValue(env.npm_config_output);
  // A bare `true` means npm swallowed the flag; the value then arrives as a positional.
  opt.format ??= envText(env.npm_config_format);
}

function envValue(value: string | undefined): string | undefined {
  return value || undefined;
}

function applyEnvFlags(opt: RawOptions, env: NodeJS.ProcessEnv): void {
  opt.pack ||= isEnvSet(env.npm_config_pack);
  opt.stdin ||= isEnvSet(env.npm_config_stdin);
  opt.quiet ||= isEnvSet(env.npm_config_quiet);
}

/** The environment supplies a task only when the command line has no task source. */
function applyEnvTask(opt: RawOptions, env: NodeJS.ProcessEnv): void {
  if (TASK_SOURCES.some((source) => Boolean(opt[source.key]))) return;
  opt.task = envText(env.npm_config_task);
  if (opt.task) return;
  opt.goal = envText(env.npm_config_goal);
  if (!opt.goal) opt.taskFile = env.npm_config_task_file || undefined;
}

/** npm sets a bare `true` when it swallowed only the flag. */
function envText(value: string | undefined): string | undefined {
  return value && value !== 'true' ? value : undefined;
}

function isEnvSet(value: string | undefined): boolean {
  return value === 'true' || value === '';
}

function envNumber(name: string, value: string | undefined): number | undefined {
  if (!value) return undefined;
  if (value === 'true') throw invalidArgument(`npm consumed ${name}. In PowerShell, run: npm run context '--' ...`);
  const option = CONTEXT_PREPARE_COMMAND_SPEC.options.find((o) => o.name === name);
  const error = option && findOptionError('context prepare', option, [value]);
  if (error) throw error;
  return Number(value);
}

function resolveFormat(format?: string): 'json' | 'markdown' {
  if (!format || format === 'json') return 'json';
  if (format === 'markdown') return 'markdown';
  throw invalidArgument(`Invalid format: ${format}. Supported formats are 'json' or 'markdown'`);
}

function readStdin(): string {
  try {
    return fs.readFileSync(0, 'utf-8').trim();
  } catch (err) {
    throw new Error('Failed to read from standard input: ' + (err instanceof Error ? err.message : String(err)));
  }
}

function readTaskFile(filePath: string): string {
  const p = path.resolve(filePath);
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) throw invalidArgument(`Task file not found: ${p}`);
  return fs.readFileSync(p, 'utf-8').trim();
}
