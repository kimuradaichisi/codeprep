/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect } from 'vitest';
import { parseServerArgs, ServerArgumentError } from '../serverArgs';

describe('MCP server arguments', () => {
  it('reads the workspace in each accepted form', () => {
    for (const args of [['--workspace', 'w'], ['-w', 'w'], ['--workspace=w'], ['-w', 'w', '--workspace=w']]) {
      expect(parseServerArgs(args)).toEqual({ workspace: 'w' });
    }
    expect(parseServerArgs([])).toEqual({ workspace: undefined });
  });

  it.each([
    [['--workspace'], 'requires a path'],
    [['-w'], 'requires a path'],
    [['--workspace='], 'requires a path'],
    [['--workspace', ' '], 'requires a path'],
    [['--workspace', '-w'], 'requires a path'],
    [['--verbose'], 'Unknown argument: --verbose'],
    [['some/path'], 'Unknown argument: some/path'],
    [['--workspace', 'a', '-w', 'b'], 'more than once'],
  ])('rejects %j', (args, message) => {
    expect(() => parseServerArgs(args)).toThrow(ServerArgumentError);
    expect(() => parseServerArgs(args)).toThrow(message);
  });
});
