// Fixtures for repositories whose git configuration names a command. The command only writes a
// line into a marker file outside the repository.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { GitCliClient } from '../../../../git/infrastructure/GitCliClient';
import { tryListGitFiles } from '../../filesystem/GitLsFilesScanner';
import { GitChangedFilesReader } from '../GitChangedFilesReader';
import { GitCoChangeClient } from '../GitCoChangeClient';
import { GitHistoryReader } from '../GitHistoryReader';
import { GitMetadataClient } from '../GitMetadataClient';

export type Sandbox = Readonly<{
  root: string;
  marker: string;
  globalConfig: string;
  marks(): readonly string[];
  clear(): void;
  command(label: string): string;
  git(cwd: string, ...args: string[]): string;
  repository(name: string): string;
  dispose(): void;
}>;

export const slashes = (value: string): string => value.replace(/\\/g, '/');

/** Changes only the timestamp, so git has to read the content again. */
export const makeStale = (file: string): void => {
  const past = new Date(Date.now() - Math.floor(Math.random() * 1e8) - 1e6);
  utimesSync(file, past, past);
};

export const createSandbox = (): Sandbox => {
  const root = mkdtempSync(join(tmpdir(), 'codeprep-gitconfig-'));
  const marker = slashes(join(root, 'marker'));
  const globalConfig = join(root, 'global.gitconfig');
  writeFileSync(globalConfig, '[user]\n name = t\n email = t@example.invalid\n[core]\n autocrlf = false\n'
    + '[protocol "file"]\n allow = always\n');
  // The user's own git settings stay out of the tests, for the product code as well.
  vi.stubEnv('GIT_CONFIG_GLOBAL', globalConfig);
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  const git = (cwd: string, ...args: string[]): string =>
    execFileSync('git', args, { cwd, stdio: 'pipe' }).toString('utf8');
  return {
    root, marker, globalConfig, git,
    marks: () => (existsSync(marker) ? readFileSync(marker, 'utf8').trim().split('\n') : []),
    clear: () => rmSync(marker, { force: true }),
    command: label => `echo ${label}>>'${marker}'`,
    repository: name => createRepository(join(root, name), git),
    dispose: () => {
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    },
  };
};

const createRepository = (directory: string, git: Sandbox['git']): string => {
  mkdirSync(directory, { recursive: true });
  git(directory, 'init', '--quiet');
  writeFileSync(join(directory, 'a.txt'), 'one\n');
  git(directory, 'add', '.');
  git(directory, 'commit', '--quiet', '-m', 'first');
  return directory;
};

export const writeHook = (directory: string, command: string): void => {
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'post-index-change'), `#!/bin/sh\n${command}\n`, { mode: 0o755 });
};

export const addAttributes = (repository: string, line: string): void =>
  appendFileSync(join(repository, '.gitattributes'), `${line}\n`);

/** Every way the product reads a repository with git. */
export const analyze = async (rootPath: string) => {
  const project = { id: 'p', name: 'P', rootPath };
  const cli = new GitCliClient();
  const reader = new GitChangedFilesReader();
  return {
    metadata: await new GitMetadataClient().getMetadata(project),
    history: await new GitHistoryReader().getCommitPaths(project, 'HEAD'),
    coChange: await new GitCoChangeClient().recommend(project, 'a.txt'),
    working: await reader.list(rootPath, { mode: 'working' }).catch((error: Error) => error.message),
    listed: await tryListGitFiles(rootPath),
    modified: await cli.getModifiedFiles(rootPath),
    diff: await cli.getDiff(rootPath),
    recent: await cli.getRecentFiles(rootPath),
  };
};
