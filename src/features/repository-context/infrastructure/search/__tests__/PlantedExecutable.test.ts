import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GitCliClient } from '../../../../git/infrastructure/GitCliClient';
import { tryListGitFiles } from '../../filesystem/GitLsFilesScanner';
import { DocGraphClient } from '../../recommendation/DocGraphClient';
import { nodeProcessRunner, type ProcessRunner } from '../RipgrepClient';
import { RipgrepProbe } from '../RipgrepProbe';

vi.mock('vscode', () => ({}));

// A copy of hostname.exe stands in for a planted program: it is harmless and never
// answers like rg or git, so the output shows which file was started.
const standIn = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'hostname.exe');

// Windows leaves the current folder out of the program search when this variable exists,
// which would let every test below pass without any protection.
const NO_CWD_SEARCH = 'NoDefaultCurrentDirectoryInExePath';

describe.skipIf(process.platform !== 'win32')('executables planted in the analyzed folder', () => {
  let workspace = '';
  const inherited = process.env[NO_CWD_SEARCH];

  beforeAll(() => {
    delete process.env[NO_CWD_SEARCH];
    workspace = mkdtempSync(join(tmpdir(), 'codeprep-planted-'));
    expect(spawnSync('git', ['init', '--quiet'], { cwd: workspace }).status).toBe(0);
    writeFileSync(join(workspace, 'note.txt'), 'note\n');
    const bin = join(workspace, '.docgraph', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(workspace, '.docgraph', 'graph.db'), '');
    ['rg.exe', 'git.exe', 'docgraph.exe', join('.docgraph', 'bin', 'docgraph.exe')]
      .forEach(name => copyFileSync(standIn, join(workspace, name)));
  });

  afterAll(() => {
    if (inherited !== undefined) process.env[NO_CWD_SEARCH] = inherited;
    rmSync(workspace, { recursive: true, force: true });
  });

  it('would be started by a bare command name (the fixture is effective)', () => {
    const output = spawnSync('git', ['--version'], { cwd: workspace, encoding: 'utf8' });
    expect(output.stdout).not.toContain('git version');
  });

  it.each([['rg', /^ripgrep /], ['git', /^git version /]])('runs %s from PATH', async (command, banner) => {
    const output = await nodeProcessRunner.run(command, ['--version'], workspace);
    expect(output.stdout).toMatch(banner);
  });

  it('probes rg from PATH when started inside the folder', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(workspace);
    await expect(new RipgrepProbe().probe()).resolves.toEqual({ state: 'ready' });
    cwd.mockRestore();
  });

  it('lists files with git from PATH', async () => {
    await expect(tryListGitFiles(workspace)).resolves.toContain('note.txt');
  });

  it('does not start the docgraph of the analyzed folder', async () => {
    vi.stubEnv('CODEPREP_DOCGRAPH_PATH', '');
    vi.stubEnv('PATH', '');
    const runs: Promise<unknown>[] = [];
    const recording: ProcessRunner = {
      run: (command, args, cwd) => {
        const run = nodeProcessRunner.run(command, args, cwd);
        runs.push(run);
        return run;
      },
    };
    await new DocGraphClient(recording).findRelated({ id: 'p', name: 'P', rootPath: workspace }, 'note.txt');
    vi.unstubAllEnvs();
    expect(runs).toHaveLength(1);
    await expect(runs[0]).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('reads the git status with git from PATH', async () => {
    const result = await new GitCliClient().getModifiedFiles(workspace);
    expect(result.isSuccess && result.value).toContain('note.txt');
  });
});
