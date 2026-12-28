/*
 * Copyright 2026 CodePrep Contributors
 */

export class ServerArgumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServerArgumentError';
  }
}

export type ServerArgs = Readonly<{ workspace?: string }>;

const WORKSPACE_FLAGS: readonly string[] = ['--workspace', '-w'];
const INLINE_PREFIX = '--workspace=';

/** The server takes the workspace and nothing else. Anything it would ignore is an error. */
export function parseServerArgs(args: readonly string[]): ServerArgs {
  const values: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (WORKSPACE_FLAGS.includes(token)) values.push(requireValue(token, args[++i]));
    else if (token.startsWith(INLINE_PREFIX)) values.push(requireValue('--workspace', token.slice(INLINE_PREFIX.length), true));
    else throw new ServerArgumentError(`Unknown argument: ${token}. The only argument is --workspace <path> (-w).`);
  }
  if (new Set(values).size > 1) {
    throw new ServerArgumentError('--workspace was specified more than once with different values.');
  }
  return { workspace: values[0] };
}

/** A separate value that starts with "-" is the next option, so the value is missing. */
function requireValue(flag: string, value: string | undefined, inline = false): string {
  if (value === undefined || !value.trim() || (!inline && value.startsWith('-'))) {
    throw new ServerArgumentError(`${flag} requires a path.`);
  }
  return value;
}
