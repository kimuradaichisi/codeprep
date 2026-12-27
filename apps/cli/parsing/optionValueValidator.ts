/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CliOptionSpec } from '../catalog/cliSpec';
import { RETIRED_OPTIONS } from '../catalog/retiredOptions';
import { invalidArgument, type CliError } from '../errors/cliError';

export function retiredError(flag: string, replacement: string): CliError {
  return invalidArgument(`${flag} was retired and is no longer accepted. ${replacement}`);
}

export function findOptionError(command: string, option: CliOptionSpec, values: readonly string[]): CliError | undefined {
  // Boolean flags only ever store '', so a repeated flag counts as one value.
  if (!option.repeatable && new Set(values).size > 1) {
    return invalidArgument(`Option ${option.name} was specified more than once with different values.`);
  }
  for (const value of values) {
    const error = findValueError(command, option, value);
    if (error) return error;
  }
  return undefined;
}

function findValueError(command: string, option: CliOptionSpec, value: string): CliError | undefined {
  const retired = RETIRED_OPTIONS[command]?.find((r) => r.name === option.name && r.value === value);
  if (retired) return retiredError(`${option.name} ${value}`, retired.replacement);
  const label = option.name.replace(/^--/, '');
  if (option.choices && !option.choices.includes(value)) {
    return invalidArgument(`Invalid ${label}: ${value}. Supported values are: ${option.choices.join(', ')}`);
  }
  return option.type === 'number' ? findNumberError(label, value) : undefined;
}

function findNumberError(label: string, value: string): CliError | undefined {
  const parsed = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (parsed >= 1 && parsed <= Number.MAX_SAFE_INTEGER) return undefined;
  return invalidArgument(`Invalid ${label}: ${value}. Expected a positive integer.`);
}
