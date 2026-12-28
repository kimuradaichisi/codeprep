/*
 * Copyright 2026 CodePrep Contributors
 */
import type { InputSchema } from './inputSchema';
import { assertMatchesSchema, isObjectValue } from './schemaValidator';

type ToolArguments = Readonly<Record<string, unknown>>;

export type ToolContract = Readonly<{ inputSchema: InputSchema }>;

export type InputRules = Readonly<{
  /** Inputs that no longer exist, with what to do instead. */
  retired?: Readonly<Record<string, string>>;
  /** Runs before the schema, where the schema's own message would not explain enough. */
  explain?: (args: ToolArguments) => void;
  /** Combinations of fields that the schema cannot express. Runs after the schema. */
  combine?: (args: ToolArguments) => void;
}>;

/**
 * Wraps a tool handler so that it only ever sees arguments that its definition accepts.
 * Omitted arguments are the same as an empty object.
 */
export function withValidInput<C, T, R>(
  contract: ToolContract,
  run: (container: C, input: T) => Promise<R>,
  rules: InputRules = {}
): (container: C, rawArgs?: unknown) => Promise<R> {
  return async (container, rawArgs) => run(container, readToolInput(contract, rawArgs, rules) as T);
}

function readToolInput(contract: ToolContract, rawArgs: unknown, rules: InputRules): ToolArguments {
  const args = rawArgs === undefined ? {} : rawArgs;
  if (!isObjectValue(args)) throw new Error('Input must be an object');
  assertNotRetired(args, rules.retired ?? {});
  rules.explain?.(args);
  assertMatchesSchema(contract.inputSchema, args);
  rules.combine?.(args);
  return args;
}

function assertNotRetired(args: ToolArguments, retired: Readonly<Record<string, string>>): void {
  for (const [name, replacement] of Object.entries(retired)) {
    if (args[name] !== undefined) {
      throw new Error(`Input "${name}" was retired and is no longer accepted. ${replacement}`);
    }
  }
}
