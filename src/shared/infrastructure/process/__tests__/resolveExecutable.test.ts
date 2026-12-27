import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveExecutable, type ExecutableFs, type ResolveOptions } from '../resolveExecutable';

const fakeFs = (files: readonly string[], links: Readonly<Record<string, string>> = {}): ExecutableFs => ({
  isExecutable: file => files.includes(file),
  realPath: target => links[target] ?? target,
});

const posix = (PATH: string, fs: ExecutableFs): ResolveOptions => ({ env: { PATH }, platform: 'linux', fs });
const windows = (env: Record<string, string>, fs: ExecutableFs): ResolveOptions => ({ env, platform: 'win32', fs });

describe('resolveExecutable on POSIX', () => {
  it('returns the first match on PATH', () => {
    const fs = fakeFs(['/b/rg', '/c/rg']);
    expect(resolveExecutable('rg', '/repo', posix('/a:/b:/c', fs))).toBe('/b/rg');
  });

  it('ignores empty and relative PATH entries', () => {
    const fs = fakeFs(['rg', 'bin/rg', '/repo/rg', '/usr/bin/rg']);
    expect(resolveExecutable('rg', '/repo', posix(':.:bin:/usr/bin', fs))).toBe('/usr/bin/rg');
  });

  it('skips PATH entries under the working directory', () => {
    const fs = fakeFs(['/repo/node_modules/.bin/rg', '/repo/rg', '/repo-tools/rg']);
    const options = posix('/repo/node_modules/.bin:/repo:/repo-tools', fs);
    expect(resolveExecutable('rg', '/repo', options)).toBe('/repo-tools/rg');
  });

  it('skips a match whose real path is under the working directory', () => {
    const fs = fakeFs(['/link/rg', '/usr/bin/rg'], { '/link/rg': '/repo/rg' });
    expect(resolveExecutable('rg', '/repo', posix('/link:/usr/bin', fs))).toBe('/usr/bin/rg');
  });

  it('skips a match under the real location of a linked working directory', () => {
    const fs = fakeFs(['/real/repo/rg'], { '/link': '/real/repo' });
    expect(() => resolveExecutable('rg', '/link', posix('/real/repo', fs))).toThrow('ENOENT');
  });

  it.each(['', '/nowhere'])('throws ENOENT when PATH is %j', PATH => {
    expect(() => resolveExecutable('rg', '/repo', posix(PATH, fakeFs([])))).toThrow(
      expect.objectContaining({ code: 'ENOENT' }),
    );
  });

  it.each(['/repo/.docgraph/bin/docgraph', './tools/docgraph'])('keeps a command given as a path: %s', command => {
    expect(resolveExecutable(command, '/repo', posix('/usr/bin', fakeFs([])))).toBe(command);
  });
});

describe('resolveExecutable on Windows', () => {
  it('reads the Path variable whatever its letter case and only tries .com and .exe', () => {
    const fs = fakeFs(['C:\\a\\git.cmd', 'C:\\b\\git.exe']);
    expect(resolveExecutable('git', 'D:\\repo', windows({ Path: 'C:\\a;C:\\b' }, fs))).toBe('C:\\b\\git.exe');
  });

  it('accepts quoted entries, including one that contains a separator', () => {
    const fs = fakeFs(['C:\\Program Files\\a;b\\rg.exe']);
    const options = windows({ PATH: '"C:\\Program Files\\a;b"' }, fs);
    expect(resolveExecutable('rg', 'D:\\repo', options)).toBe('C:\\Program Files\\a;b\\rg.exe');
  });

  it('accepts UNC entries', () => {
    const fs = fakeFs(['\\\\server\\share\\rg.exe']);
    const options = windows({ PATH: '\\\\server\\share' }, fs);
    expect(resolveExecutable('rg', 'D:\\repo', options)).toBe('\\\\server\\share\\rg.exe');
  });

  it('ignores empty, relative, rooted and drive-relative entries', () => {
    const fs = fakeFs(['rg.exe', 'bin\\rg.exe', '\\tools\\rg.exe', 'C:tools\\rg.exe']);
    const options = windows({ PATH: ';.;bin;\\tools;C:tools' }, fs);
    expect(() => resolveExecutable('rg', 'D:\\repo', options)).toThrow('ENOENT');
  });

  it('skips entries under the working directory regardless of letter case', () => {
    const fs = fakeFs(['D:\\REPO\\bin\\rg.exe', 'C:\\tools\\rg.exe']);
    const options = windows({ PATH: 'D:\\REPO\\bin;C:\\tools' }, fs);
    expect(resolveExecutable('rg', 'd:\\repo', options)).toBe('C:\\tools\\rg.exe');
  });

  it('does not add an extension to a name that already has one', () => {
    const fs = fakeFs(['C:\\tools\\rg.exe']);
    expect(resolveExecutable('rg.exe', 'D:\\repo', windows({ PATH: 'C:\\tools' }, fs))).toBe(
      'C:\\tools\\rg.exe',
    );
  });
});

describe('resolveExecutable with the real file system', () => {
  const fileName = process.platform === 'win32' ? 'tool.exe' : 'tool';
  let root = '';

  const place = (directory: string): string => {
    mkdirSync(join(root, directory), { recursive: true });
    writeFileSync(join(root, directory, fileName), '', { mode: 0o755 });
    return join(root, directory, fileName);
  };
  const resolve = (...directories: readonly string[]) =>
    resolveExecutable('tool', join(root, 'repo'), { env: { PATH: directories.map(d => join(root, d)).join(delimiter) } });

  beforeEach(() => {
    root = realpathSync.native(mkdtempSync(join(tmpdir(), 'codeprep-path-')));
    mkdirSync(join(root, 'repo'));
  });

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('searches again when PATH changes or the found file disappears', () => {
    const first = place('a');
    const second = place('b');
    expect(resolve('a', 'b')).toBe(first);
    expect(resolve('b', 'a')).toBe(second);
    rmSync(first);
    expect(resolve('a', 'b')).toBe(second);
  });

  it('does not remember that a command was missing', () => {
    expect(() => resolve('a')).toThrow('ENOENT');
    const installed = place('a');
    expect(resolve('a')).toBe(installed);
  });

  it('skips a linked directory that points into the working directory', () => {
    place(join('repo', 'bin'));
    symlinkSync(join(root, 'repo', 'bin'), join(root, 'link'), 'junction');
    expect(() => resolve('link')).toThrow('ENOENT');
  });
});
