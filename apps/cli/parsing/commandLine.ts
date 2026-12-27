/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CliCommandSpec, CliOptionSpec } from '../catalog/cliSpec';
import { GLOBAL_OPTIONS } from '../catalog/commandCatalog';
import { RETIRED_OPTIONS } from '../catalog/retiredOptions';
import { invalidArgument, type CliError } from '../errors/cliError';
import { findOptionError, retiredError } from './optionValueValidator';

/** Arguments of one command, read against its catalog entry. Options are keyed by their canonical name. */
export interface ParsedCommandLine {
  readonly values: ReadonlyMap<string, readonly string[]>;
  readonly positionals: readonly string[];
  /** First problem found. Kept instead of thrown so that --help / --version still work. */
  readonly error?: CliError;
}

interface ScanState {
  readonly spec: CliCommandSpec;
  readonly args: readonly string[];
  readonly values: Map<string, string[]>;
  readonly positionals: string[];
  readonly errors: CliError[];
}

export function parseCommandLine(spec: CliCommandSpec, args: readonly string[]): ParsedCommandLine {
  const state: ScanState = { spec, args, values: new Map(), positionals: [], errors: [] };
  for (let i = 0; i < args.length; i++) i += readToken(state, i);
  collectValueErrors(state);
  return { values: state.values, positionals: state.positionals, error: state.errors[0] };
}

export function optionValue(line: ParsedCommandLine, name: string): string | undefined {
  return line.values.get(name)?.[0];
}

export function numberValue(line: ParsedCommandLine, name: string): number | undefined {
  const value = optionValue(line, name);
  return value === undefined ? undefined : Number(value);
}

/** Returns how many of the following arguments were consumed. */
function readToken(state: ScanState, index: number): number {
  const token = state.args[index] ?? '';
  if (token === '--') return 0;
  if (!token.startsWith('-')) {
    state.positionals.push(token);
    return 0;
  }
  const { flag, inline } = splitToken(token);
  const option = findOption(state.spec, flag);
  return option ? readOption(state, option, index, inline) : readUnaccepted(state, flag, index, inline);
}

function splitToken(token: string): { flag: string; inline?: string } {
  const eq = token.indexOf('=');
  return eq < 0 ? { flag: token } : { flag: token.slice(0, eq), inline: token.slice(eq + 1) };
}

function findOption(spec: CliCommandSpec, flag: string): CliOptionSpec | undefined {
  return [...spec.options, ...GLOBAL_OPTIONS].find((o) => o.name === flag || o.alias === flag);
}

function readUnaccepted(state: ScanState, flag: string, index: number, inline?: string): number {
  const retired = RETIRED_OPTIONS[state.spec.name]?.find((r) => !r.value && (r.name === flag || r.alias === flag));
  if (!retired) {
    const help = `codeprep ${state.spec.name} --help`;
    state.errors.push(invalidArgument(`Unknown option for ${state.spec.name}: ${flag}`, help));
    return 0;
  }
  state.errors.push(retiredError(flag, retired.replacement));
  const next = state.args[index + 1];
  return inline === undefined && next !== undefined && !next.startsWith('-') ? 1 : 0;
}

function readOption(state: ScanState, option: CliOptionSpec, index: number, inline?: string): number {
  if (option.type === 'boolean') return readFlag(state, option, inline);
  const value = inline ?? nextValue(state, option, index);
  storeValue(state, option, value);
  return inline === undefined && value !== undefined ? 1 : 0;
}

function storeValue(state: ScanState, option: CliOptionSpec, value: string | undefined): void {
  if (value?.trim()) addValue(state, option.name, value);
  else state.errors.push(invalidArgument(`Option ${option.name} requires a value.`));
}

function readFlag(state: ScanState, option: CliOptionSpec, inline?: string): number {
  if (inline !== undefined) state.errors.push(invalidArgument(`Option ${option.name} does not take a value.`));
  addValue(state, option.name, '');
  return 0;
}

function nextValue(state: ScanState, option: CliOptionSpec, index: number): string | undefined {
  const next = state.args[index + 1];
  if (next === undefined || option.verbatim) return next;
  return next.startsWith('-') && !/^-\d/.test(next) ? undefined : next;
}

function addValue(state: ScanState, name: string, value: string): void {
  state.values.set(name, [...(state.values.get(name) ?? []), value]);
}

function collectValueErrors(state: ScanState): void {
  for (const [name, values] of state.values) {
    const option = findOption(state.spec, name);
    const error = option && findOptionError(state.spec.name, option, values);
    if (error) state.errors.push(error);
  }
}
