import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeScopeVerify } from '../scopeVerify';
import { readScope } from '../verify';

describe('the scope named on the command line (#131)', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    [['--mode', 'scope', '--scope', 'cli'], 'cli'],
    [['--mode', 'scope', 'mcp'], 'mcp'],
    [['--mode', 'scope', 'package'], 'package'],
    [['--mode', 'scope'], ''],
  ])('reads %j as "%s"', (args, scope) => {
    expect(readScope(args)).toBe(scope);
  });

  it('runs no check and says how to name a scope when none arrives', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const run = vi.fn();

    const result = executeScopeVerify(readScope(['--mode', 'scope']), 'text', run);

    expect(result.status).toBe('FAIL');
    expect(run).not.toHaveBeenCalled();
    expect(String(error.mock.calls[0])).toContain('docs, cli, mcp, desktop');
    expect(String(error.mock.calls[0])).toContain('npm run verify:scope -- <scope>');
  });
});
