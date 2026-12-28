import { describe, expect, it } from 'vitest';
import { parseConfigList, type ConfigEntry } from '../gitConfigEntries';
import { gitEnvironment } from '../gitEnvironment';
import { readConfig, type GitQuery } from '../inspectRepositories';
import { allowsLazyFetch } from '../lazyFetchPolicy';
import { repositoryOverrides } from '../repositoryOverrides';

const local = (key: string, value = 'x'): ConfigEntry => ({ scope: 'local', key, value });
const global = (key: string, value: string): ConfigEntry => ({ scope: 'global', key, value });
const answering = (stdout: string): GitQuery => async () => ({ stdout, stderr: '', exitCode: 0 });
const guard = 'command\0codeprep.guard\n1\0';

describe('parseConfigList', () => {
  it('reads values with line breaks and keys without a value', () => {
    expect(parseConfigList('local\0a.b\n1\n2\0worktree\0c.d\0')).toEqual([
      { scope: 'local', key: 'a.b', value: '1\n2' },
      { scope: 'worktree', key: 'c.d' },
    ]);
    expect(parseConfigList('')).toEqual([]);
  });
});

describe('repositoryOverrides', () => {
  it('empties a filter only the repository defines and never leaves it required', () => {
    expect(repositoryOverrides([local('filter.a=b.clean'), local('filter.a=b.required', 'true')]))
      .toEqual([['filter.a=b.clean', ''], ['filter.a=b.required', 'false']]);
  });

  it("restores the user's value for the keys the repository sets", () => {
    const entries = [global('filter.lfs.clean', 'git-lfs clean'), global('filter.lfs.required', 'true'), local('filter.lfs.clean')];
    expect(repositoryOverrides(entries)).toEqual([['filter.lfs.clean', 'git-lfs clean']]);
  });

  it("leaves the user's filters alone", () => {
    expect(repositoryOverrides([global('filter.lfs.clean', 'git-lfs clean'), local('core.autocrlf')])).toEqual([]);
  });

  it('replaces a git-lfs extension with one that changes nothing', () => {
    expect(repositoryOverrides([local('lfs.Extension.e.clean')])).toEqual([['lfs.Extension.e.clean', 'cat']]);
    expect(repositoryOverrides([global('lfs.extension.e.clean', 'mine'), local('lfs.extension.e.clean')]))
      .toEqual([['lfs.extension.e.clean', 'mine']]);
  });

  it('disables a configured hook by name', () => {
    expect(repositoryOverrides([local('hook.x=y.command')])).toEqual([['hook.x=y.enabled', 'false']]);
  });
});

describe('allowsLazyFetch', () => {
  const clone = [local('remote.origin.url', 'https://example.invalid/r.git'), local('remote.origin.promisor', 'true')];

  it('keeps what clone, sparse checkout, submodules and common tools write', () => {
    const written = [
      'core.repositoryformatversion', 'core.filemode', 'core.bare', 'core.logallrefupdates', 'core.symlinks',
      'core.ignorecase', 'core.precomposeunicode', 'core.autocrlf', 'core.worktree', 'core.sparsecheckout',
      'core.sparsecheckoutcone', 'extensions.objectformat', 'extensions.worktreeconfig', 'remote.origin.fetch',
      'remote.origin.partialclonefilter', 'remote.origin.tagopt', 'branch.feature/a.b.remote', 'branch.main.merge',
      'branch.main.rebase', 'submodule.active', 'submodule.s.url', 'submodule.s.active', 'user.name', 'user.email',
      'lfs.repositoryformatversion', 'branch.main.vscode-merge-base', 'remote.origin.gh-resolved', 'core.hookspath',
    ].map(key => local(key));
    expect(allowsLazyFetch([...clone, ...written, local('extensions.partialclone', 'origin')])).toBe(true);
  });

  it.each(['https://example.invalid/r.git', 'ssh://git@example.invalid/r', 'git@example.invalid:team/r.git'])(
    'keeps a normal partial clone of %s working', url => {
      expect(allowsLazyFetch([local('remote.origin.url', url), local('remote.origin.promisor', 'true')])).toBe(true);
    });

  it.each([
    local('core.sshcommand'), local('core.gitproxy'), local('credential.helper'), local('protocol.ext.allow'),
    local('url.ext::x.insteadof'), local('remote.origin.uploadpack'), local('remote.origin.vcs'),
    local('http.cookiefile'), local('http.https://example.invalid/.savecookies'),
    local('remote.origin.url', 'ext::sh -c x'), local('remote.origin.url', '../inside'),
    local('remote.other.promisor'), local('extensions.partialclone', '../inside'),
    local('http.proxy'), local('http.sslverify', 'false'), local('http.https://example.invalid/.sslverify', 'false'),
    local('http.extraheader'), local('remote.origin.proxy'), local('remote.origin.pushurl'), local('include.path'),
    local('some.unknown'), { scope: 'worktree', key: 'http.proxy', value: 'x' },
  ])('turns it off for %o', entry => {
    expect(allowsLazyFetch([...clone, entry])).toBe(false);
  });

  it("ignores the user's own settings", () => {
    expect(allowsLazyFetch([...clone, global('core.sshcommand', 'ssh')])).toBe(true);
  });
});

describe('gitEnvironment', () => {
  it('appends after the variables the user has', () => {
    const env = gitEnvironment({ GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'a.b' }, [['c.d', 'e']], true);
    expect(env).toMatchObject({ GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'a.b', GIT_CONFIG_KEY_1: 'c.d', GIT_CONFIG_VALUE_1: 'e' });
    expect(env.GIT_NO_LAZY_FETCH).toBeUndefined();
  });

  it('leaves an invalid count for git to report', () => {
    expect(gitEnvironment({ GIT_CONFIG_COUNT: 'x' }, [['c.d', 'e']], false))
      .toMatchObject({ GIT_CONFIG_COUNT: 'x', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none' });
  });
});

describe('readConfig', () => {
  it('stops when git ignores GIT_CONFIG_* (before Git 2.31)', async () => {
    await expect(readConfig(answering('local\0a.b\n1\0'), [], '.')).rejects.toThrow('Git 2.31');
  });

  it('stops when a command setting has a name that cannot be written back', async () => {
    await expect(readConfig(answering(`${guard}local\0filter.\uFFFD.clean\nx\0`), [], '.')).rejects.toThrow('UTF-8');
  });

  it('passes the output of a failed listing on', async () => {
    const failing: GitQuery = async () => ({ stdout: '', stderr: 'fatal: bad config', exitCode: 128 });
    await expect(readConfig(failing, [], '.')).rejects.toMatchObject({ output: { exitCode: 128 } });
  });
});
