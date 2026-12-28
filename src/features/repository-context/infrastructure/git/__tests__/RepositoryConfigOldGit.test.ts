import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyze, createSandbox, makeStale, writeHook, type Sandbox } from './hostileRepository';

vi.mock('vscode', () => ({}));
// Git before 2.31 does not know GIT_CONFIG_COUNT: take it away from the git the product starts.
vi.mock('../../../../../shared/infrastructure/process/spawnProcess', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../../../shared/infrastructure/process/spawnProcess')>();
  return {
    spawnProcess: (...[file, args, options]: Parameters<typeof actual.spawnProcess>) =>
      actual.spawnProcess(file, args, { ...options, env: { ...options.env, GIT_CONFIG_COUNT: undefined } }),
  };
});
// Each case starts git many times.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let box: Sandbox;
let repo = '';

beforeEach(() => {
  box = createSandbox();
  repo = box.repository('repo');
  box.git(repo, 'config', 'core.fsmonitor', box.command('fsmonitor'));
  writeHook(join(repo, '.git', 'hooks'), box.command('hook'));
  writeFileSync(join(repo, 'new.txt'), 'new\n');
  makeStale(join(repo, 'a.txt'));
});

afterEach(() => box.dispose());

describe('a git that ignores GIT_CONFIG_*', () => {
  it('still lists files and history without running anything, and refuses status', async () => {
    const result = await analyze(repo);
    expect(box.marks()).toEqual([]);
    expect(result.listed).toContain('new.txt');
    expect(result.history).toEqual({ paths: ['a.txt'] });
    expect(result.metadata.warning?.kind).toBe('gitFailure');
    expect(result.working).toContain('Git 2.31 or later is required');
    expect(result.modified.isFailure && result.diff.isFailure && result.recent.isFailure).toBe(true);
  });
});
