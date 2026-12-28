import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addAttributes, analyze, createSandbox, makeStale, type Sandbox } from './hostileRepository';

vi.mock('vscode', () => ({}));
// Each case starts git many times.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let template: Sandbox;
let box: Sandbox;
let repo = '';
let inner = '';
let nested = '';

// Adding submodules takes seconds, so they are added once and every case gets a copy. git records
// the paths between a repository and its submodules as relative ones, so a copy stands on its own.
beforeAll(() => {
  template = createSandbox();
  template.repository('leaf');
  const middle = template.repository('middle');
  template.git(middle, 'submodule', '--quiet', 'add', '../leaf', 'leaf');
  template.git(middle, 'commit', '--quiet', '-m', 'leaf');
  const source = template.repository('repo');
  template.git(source, 'submodule', '--quiet', 'add', '../middle', 'mid dle');
  template.git(source, 'submodule', '--quiet', 'update', '--init', '--recursive');
  template.git(source, 'commit', '--quiet', '-m', 'middle');
});

beforeEach(() => {
  box = createSandbox();
  repo = join(box.root, 'repo');
  cpSync(join(template.root, 'repo'), repo, { recursive: true });
  inner = join(repo, 'mid dle');
  nested = join(inner, 'leaf');
});

afterEach(() => box.dispose());
afterAll(() => template.dispose());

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
  it('uses a fixture whose submodules belong to the copy', () => {
    for (const directory of [inner, nested]) {
      const gitDir = box.git(directory, 'rev-parse', '--absolute-git-dir').trim();
      expect(gitDir).toContain(`${basename(box.root)}/repo/.git/modules/`);
    }
  });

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
