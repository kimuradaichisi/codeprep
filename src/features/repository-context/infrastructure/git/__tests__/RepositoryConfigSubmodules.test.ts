import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addAttributes, analyze, createSandbox, makeStale, type Sandbox } from './hostileRepository';

vi.mock('vscode', () => ({}));
// Each case starts git many times.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let box: Sandbox;
let repo = '';
let inner = '';
let nested = '';

beforeEach(() => {
  box = createSandbox();
  box.repository('leaf');
  const middle = box.repository('middle');
  box.git(middle, 'submodule', '--quiet', 'add', '../leaf', 'leaf');
  box.git(middle, 'commit', '--quiet', '-m', 'leaf');
  repo = box.repository('repo');
  box.git(repo, 'submodule', '--quiet', 'add', '../middle', 'mid dle');
  box.git(repo, 'submodule', '--quiet', 'update', '--init', '--recursive');
  box.git(repo, 'commit', '--quiet', '-m', 'middle');
  inner = join(repo, 'mid dle');
  nested = join(inner, 'leaf');
});

afterEach(() => box.dispose());

const config = (cwd: string, name: string, value: string) => box.git(cwd, 'config', name, value);

const stale = () => [inner, nested].forEach(directory => makeStale(join(directory, 'a.txt')));

const expectOnlyPlainGitRunsIt = async (args: readonly string[], cwd = repo) => {
  stale();
  box.git(repo, ...args);
  expect(box.marks()).not.toEqual([]);
  box.clear();
  stale();
  const result = await analyze(cwd);
  expect(box.marks()).toEqual([]);
  return result;
};

describe('commands named in the configuration of a submodule', () => {
  it('core.fsmonitor', async () => {
    config(inner, 'core.fsmonitor', box.command('fsmonitor'));
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it.each(['submodule', 'nested submodule'])('a filter of a %s', async level => {
    const target = level === 'submodule' ? inner : nested;
    addAttributes(target, '*.txt filter=sub');
    config(target, 'filter.sub.clean', `${box.command('filter')}; cat`);
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it('a filter when the analyzed folder is a subdirectory', async () => {
    addAttributes(inner, '*.txt filter=sub');
    config(inner, 'filter.sub.clean', `${box.command('filter')}; cat`);
    const folder = join(repo, 'folder');
    mkdirSync(folder);
    await expectOnlyPlainGitRunsIt(['status', '--porcelain'], folder);
  });

  it.each(['external', 'textconv'])('diff.%s with diff.submodule=diff', async kind => {
    writeFileSync(join(inner, 'a.txt'), 'two\n');
    config(repo, 'diff.submodule', 'diff');
    if (kind === 'textconv') addAttributes(inner, '*.txt diff=d');
    const name = kind === 'textconv' ? 'diff.d.textconv' : 'diff.external';
    config(inner, name, `${box.command(kind)} #`);
    await expectOnlyPlainGitRunsIt(['diff']);
  });
});
