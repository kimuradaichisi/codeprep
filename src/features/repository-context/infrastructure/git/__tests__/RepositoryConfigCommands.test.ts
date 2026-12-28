import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addAttributes, analyze, createSandbox, makeStale, slashes, writeHook, type Sandbox,
} from './hostileRepository';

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

const config = (name: string, value: string, cwd = repo) => box.git(cwd, 'config', name, value);

/** Plain git runs the command (the fixture works); none of the product's reads do. */
const expectOnlyPlainGitRunsIt = async (args: readonly string[], file = join(repo, 'a.txt')) => {
  makeStale(file);
  box.git(repo, ...args);
  expect(box.marks()).not.toEqual([]);
  box.clear();
  makeStale(file);
  const result = await analyze(repo);
  expect(box.marks()).toEqual([]);
  return result;
};

const modify = (cwd = repo) => writeFileSync(join(cwd, 'a.txt'), 'two\n');

describe('commands named in the analyzed repository configuration', () => {
  it('core.fsmonitor', async () => {
    config('core.fsmonitor', box.command('fsmonitor'));
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it('a hook in .git/hooks', async () => {
    writeHook(join(repo, '.git', 'hooks'), box.command('hook'));
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it('core.hooksPath', async () => {
    writeHook(join(repo, 'hooks'), box.command('hooksPath'));
    config('core.hooksPath', 'hooks');
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it.each(['clean', 'process'])('filter.<name>.%s with "=" and "." in the name', async property => {
    addAttributes(repo, '*.txt filter=a=b.c');
    config(`filter.a=b.c.${property}`, `${box.command(property)}; cat`);
    config('filter.a=b.c.required', 'true');
    // git itself fails for "process" here (the command does not speak the protocol).
    const plain = property === 'clean' ? ['status', '--porcelain'] : ['-c', 'filter.a=b.c.required=false', 'status'];
    makeStale(join(repo, 'a.txt'));
    try { box.git(repo, ...plain); } catch { /* the mark is what counts */ }
    expect(box.marks()).not.toEqual([]);
    box.clear();
    makeStale(join(repo, 'a.txt'));
    const result = await analyze(repo);
    expect(box.marks()).toEqual([]);
    expect(result.metadata.warning).toBeUndefined();
  });

  it('a filter defined in a file the configuration includes', async () => {
    addAttributes(repo, '*.txt filter=inc');
    writeFileSync(join(repo, 'extra.config'), `[filter "inc"]\n clean = "${box.command('include')}; cat"\n`);
    config('include.path', '../extra.config');
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it('a filter defined in the worktree configuration', async () => {
    addAttributes(repo, '*.txt filter=wt');
    config('extensions.worktreeConfig', 'true');
    box.git(repo, 'config', '--worktree', 'filter.wt.clean', `${box.command('worktree')}; cat`);
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it('diff.external', async () => {
    modify();
    config('diff.external', `${box.command('external')} #`);
    const result = await expectOnlyPlainGitRunsIt(['diff']);
    expect(result.diff.isSuccess && result.diff.value).toContain('+two');
  });

  it.each(['command', 'textconv'])('diff.<driver>.%s', async property => {
    modify();
    addAttributes(repo, '*.txt diff=d');
    config(`diff.d.${property}`, `${box.command(property)} #`);
    await expectOnlyPlainGitRunsIt(['diff']);
  });

  it('log.showSignature with gpg.program', async () => {
    signHead();
    const program = join(box.root, 'gpg.sh');
    writeFileSync(program, `#!/bin/sh\n${box.command('gpg')}\n`, { mode: 0o755 });
    config('log.showSignature', 'true');
    config('gpg.program', slashes(program));
    await expectOnlyPlainGitRunsIt(['log', '--name-only', '--format=']);
  });

  // Hooks defined by configuration exist from Git 2.54; older releases ignore these settings.
  it('hook.<name>.command', async context => {
    config('hook.a=b.command', box.command('configured'));
    config('hook.a=b.event', 'post-index-change');
    makeStale(join(repo, 'a.txt'));
    box.git(repo, 'status');
    if (box.marks().length === 0) context.skip();
    await expectOnlyPlainGitRunsIt(['status', '--porcelain']);
  });

  it('remote.<name>.uploadpack when a partial clone fetches missing objects', async () => {
    const clone = partialClone();
    const program = join(box.root, 'upload.sh');
    writeFileSync(program, `#!/bin/sh\n${box.command('uploadpack')}\nexec git-upload-pack "$@"\n`);
    config('remote.origin.uploadpack', `sh '${slashes(program)}'`, clone);
    await analyze(clone);
    expect(box.marks()).toEqual([]);
    box.git(clone, 'log', '--name-only', '--format=');
    expect(box.marks()).not.toEqual([]);
  });
});

const signHead = () => {
  const tree = box.git(repo, 'rev-parse', 'HEAD^{tree}').trim();
  const body = `tree ${tree}\nauthor t <t@t> 1700000000 +0000\ncommitter t <t@t> 1700000000 +0000\n`
    + 'gpgsig -----BEGIN PGP SIGNATURE-----\n \n abc\n -----END PGP SIGNATURE-----\n\nsigned\n';
  const file = join(box.root, 'commit.txt');
  writeFileSync(file, body);
  box.git(repo, 'update-ref', 'HEAD', box.git(repo, 'hash-object', '-t', 'commit', '-w', file).trim());
};

// A renamed file makes "log --name-only" need blobs that a blobless clone does not have.
const partialClone = () => {
  const server = box.repository('server');
  config('uploadpack.allowFilter', 'true', server);
  config('uploadpack.allowAnySHA1InWant', 'true', server);
  writeFileSync(join(server, 'a.txt'), 'one\ntwo\nthree\nfour\n');
  box.git(server, 'commit', '--quiet', '-am', 'second');
  box.git(server, 'mv', 'a.txt', 'b.txt');
  writeFileSync(join(server, 'b.txt'), 'one\ntwo\nthree\nfour\nfive\n');
  box.git(server, 'commit', '--quiet', '-am', 'third');
  box.git(box.root, 'clone', '--quiet', '--no-checkout', '--filter=blob:none', `file:///${slashes(server)}`, 'clone');
  return join(box.root, 'clone');
};
