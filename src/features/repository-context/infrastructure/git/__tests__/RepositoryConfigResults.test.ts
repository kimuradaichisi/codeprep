import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nodeProcessRunner } from '../../search/RipgrepClient';
import { addAttributes, analyze, createSandbox, makeStale, type Sandbox } from './hostileRepository';

vi.mock('vscode', () => ({}));
// Each case starts git many times.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let box: Sandbox;
let repo = '';

beforeEach(() => {
  box = createSandbox();
  repo = box.repository('repo');
});

afterEach(() => box.dispose());

const config = (name: string, value: string) => box.git(repo, 'config', name, value);

// The user's filter stores upper case in the repository and keeps lower case in the work tree.
const useUpperCaseFilter = () => {
  appendFileSync(box.globalConfig, `[filter "up=per"]\n clean = "${box.command('user')}; tr a-z A-Z"\n required = true\n`);
  addAttributes(repo, '*.up filter=up=per');
  writeFileSync(join(repo, 'b.up'), 'text\n');
  box.git(repo, 'add', '.');
  box.git(repo, 'commit', '--quiet', '-m', 'filtered');
  box.clear();
  makeStale(join(repo, 'b.up'));
};

const modified = async () => (await analyze(repo)).metadata.modifiedPaths;

describe('results with the protection in place', () => {
  it("keeps running the user's own filters", async () => {
    useUpperCaseFilter();
    expect(await modified()).toEqual([]);
    expect(box.marks()).toContain('user');
  });

  it.each(['clean', 'process'])("goes back to the user's filter when the repository redefines %s", async property => {
    useUpperCaseFilter();
    config(`filter.up=per.${property}`, `${box.command('repository')}; cat`);
    const result = await analyze(repo);
    expect(box.marks()).not.toContain('repository');
    expect(result.metadata.warning).toBeUndefined();
  });

  it('keeps the settings the user passes through GIT_CONFIG_*', async () => {
    mkdirSync(join(repo, 'extra'));
    writeFileSync(join(repo, 'extra', 'new.txt'), 'new\n');
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'status.showUntrackedFiles');
    vi.stubEnv('GIT_CONFIG_VALUE_0', 'all');
    expect(await modified()).toContain('extra/new.txt');
  });

  it('does not rewrite the index', async () => {
    const { statSync } = await import('node:fs');
    makeStale(join(repo, 'a.txt'));
    const before = statSync(join(repo, '.git', 'index')).mtimeMs;
    await nodeProcessRunner.run('git', ['status', '--porcelain'], repo);
    expect(statSync(join(repo, '.git', 'index')).mtimeMs).toBe(before);
  });

  it('reports a broken configuration as git does', async () => {
    appendFileSync(join(repo, '.git', 'config'), '[broken\n');
    const output = await nodeProcessRunner.run('git', ['status', '--porcelain'], repo);
    expect(output.exitCode).toBe(128);
    expect(output.stderr).toContain('bad config');
  });

  it('reports a folder that is not a repository as git does', async () => {
    const folder = join(box.root, 'plain');
    mkdirSync(folder);
    const output = await nodeProcessRunner.run('git', ['status', '--porcelain'], folder);
    expect(output.exitCode).toBe(128);
    expect(output.stderr).toContain('not a git repository');
  });

  it('refuses arguments that would hide the subcommand', async () => {
    await expect(nodeProcessRunner.run('git', ['--no-pager', 'status'], repo)).rejects.toThrow('Unsupported');
  });
});
