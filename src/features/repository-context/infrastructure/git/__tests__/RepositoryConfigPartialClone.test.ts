import { appendFileSync, cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyze, createSandbox, slashes, type Sandbox } from './hostileRepository';

vi.mock('vscode', () => ({}));
// Each case starts git many times.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const ADDRESS = 'https://example.invalid/server';
const HOOKS = ['reference-transaction', 'post-index-change', 'pre-auto-gc'];

let box: Sandbox;
let clone = '';

// A real blobless clone. Its configuration names a network address, which the user's own
// configuration redirects to the local server, so that downloads work without a network.
beforeEach(() => {
  box = createSandbox();
  const server = createServer();
  clone = join(box.root, 'clone');
  box.git(box.root, 'clone', '--quiet', '--no-checkout', '--filter=blob:none', `file:///${slashes(server)}`, clone);
  appendFileSync(box.globalConfig, `[url "file:///${slashes(server)}"]\n insteadOf = ${ADDRESS}\n`);
  box.git(clone, 'config', 'remote.origin.url', ADDRESS);
});

afterEach(() => box.dispose());

// A renamed and edited file makes "log --name-only" need blobs that the clone does not have.
const createServer = () => {
  const server = box.repository('server');
  box.git(server, 'config', 'uploadpack.allowFilter', 'true');
  box.git(server, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  writeFileSync(join(server, 'a.txt'), 'one\ntwo\nthree\nfour\n');
  box.git(server, 'commit', '--quiet', '-am', 'second');
  box.git(server, 'mv', 'a.txt', 'b.txt');
  writeFileSync(join(server, 'b.txt'), 'one\ntwo\nthree\nfour\nfive\n');
  box.git(server, 'commit', '--quiet', '-am', 'third');
  return server;
};

const addToolSettings = () => {
  const hooks = join(box.root, 'hooks');
  mkdirSync(hooks);
  HOOKS.forEach(name => writeFileSync(join(hooks, name), `#!/bin/sh\n${box.command(name)}\n`, { mode: 0o755 }));
  box.git(clone, 'config', 'core.hooksPath', slashes(hooks));
  box.git(clone, 'config', 'branch.main.vscode-merge-base', 'origin/main');
  box.git(clone, 'config', 'remote.origin.gh-resolved', 'base');
};

describe('a partial clone with the settings of common tools', () => {
  it('downloads missing objects without running the hooks of core.hooksPath', async () => {
    addToolSettings();
    const plain = join(box.root, 'plain');
    cpSync(clone, plain, { recursive: true });
    box.git(plain, 'log', '--name-only', '--format=');
    expect(box.marks()).toContain('reference-transaction');
    box.clear();

    const result = await analyze(clone);

    expect(box.marks()).toEqual([]);
    expect(result.history).toEqual({ paths: ['b.txt'] });
    expect(result.metadata.warning).toBeUndefined();
    expect(result.recent.isSuccess && result.recent.value).toContain('b.txt');
  });
});
