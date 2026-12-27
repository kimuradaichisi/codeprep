import * as os from 'os';
import * as path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { RipgrepClient, type ProcessRunner } from '../RipgrepClient';
import { RipgrepProbe } from '../RipgrepProbe';

const enoent = Object.assign(new Error('spawn rg ENOENT'), { code: 'ENOENT' });
const failing = (error: unknown): ProcessRunner => ({ run: vi.fn().mockRejectedValue(error) });
const exiting = (exitCode: number): ProcessRunner => ({ run: vi.fn().mockResolvedValue({ stdout: '', stderr: '', exitCode }) });

describe('RipgrepProbe', () => {
  it('runs rg --version and reports ready', async () => {
    const runner = exiting(0);
    await expect(new RipgrepProbe(runner).probe()).resolves.toEqual({ state: 'ready' });
    expect(runner.run).toHaveBeenCalledWith('rg', ['--version'], expect.any(String));
  });

  it('reports missing with a reason when rg is not found', async () => {
    const status = await new RipgrepProbe(failing(enoent)).probe();
    expect(status.state).toBe('missing');
    expect(status.diagnostic).toContain('ripgrep');
  });

  it.each([exiting(2), failing(new Error('EACCES'))])('reports error when rg cannot run', async (runner) => {
    const status = await new RipgrepProbe(runner).probe();
    expect(status.state).toBe('error');
    expect(status.diagnostic).toContain('rg --version');
  });
});

describe('RipgrepClient warning kind', () => {
  const search = (rootPath: string) =>
    new RipgrepClient(failing(enoent)).search({ id: 'p', name: 'P', rootPath }, 'x', 0);

  it('reports missingRg for ENOENT in an existing workspace', async () => {
    expect((await search(os.tmpdir())).warning?.kind).toBe('missingRg');
  });

  it('does not blame a missing rg when the workspace does not exist', async () => {
    expect((await search(path.join(os.tmpdir(), 'codeprep-no-such-dir'))).warning?.kind).toBe('rgFailure');
  });
});
