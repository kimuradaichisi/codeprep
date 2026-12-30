import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommandExecResult } from '../commandRunner';
import { executeScopeVerify, scopeGates } from '../scopeVerify';

const result = (success: boolean, stdout = ''): CommandExecResult => ({
  success,
  exitCode: success ? 0 : 1,
  stdout,
  stderr: '',
  durationMs: 0,
});

/** A runner that fails only the npm script of the given name. */
const failing = (script?: string) =>
  vi.fn((_cmd: string, args: readonly string[]) => (args[1] === script ? result(false, `${script} error`) : result(true)));

describe('scope verification', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['cli', 'mcp', 'desktop', 'domain'] as const)('%s also checks lint and types', (scope) => {
    expect(scopeGates(scope).map((gate) => gate.name).slice(0, 2)).toEqual(['lint', 'check-types']);
    expect(scopeGates(scope)).toHaveLength(3);
  });

  it('package runs its own command only', () => {
    expect(scopeGates('package')).toHaveLength(1);
  });

  it('docs also looks for conflict markers', () => {
    expect(scopeGates('docs').map((gate) => gate.name)).toEqual(['conflict-markers', 'cli:docs:check']);
  });

  it.each(['lint', 'check-types', 'cli:test'])('fails and names the gate when %s fails', (script) => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const run = failing(script);

    const res = executeScopeVerify('cli', 'text', run);

    expect(res.status).toBe('FAIL');
    expect(res.gates?.filter((gate) => gate.status === 'FAIL').map((gate) => gate.name)).toEqual([script]);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('passes when every gate succeeds, reporting lint errors only', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const run = failing();

    expect(executeScopeVerify('desktop', 'text', run).status).toBe('PASS');
    expect(run.mock.calls[0]?.[1]).toContain('--quiet');
  });

  it.each(['unknown', 'toString'])('rejects the scope %s without running anything', (scope) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const run = failing();

    expect(executeScopeVerify(scope, 'text', run).status).toBe('FAIL');
    expect(run).not.toHaveBeenCalled();
  });
});
