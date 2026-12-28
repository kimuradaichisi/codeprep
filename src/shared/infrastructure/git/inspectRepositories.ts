/*
 * Copyright 2026 CodePrep Contributors
 */
import { existsSync, realpathSync } from 'node:fs';
import * as path from 'node:path';
import type { ProcessOutput } from '../process/spawnProcess';
import { isRepositoryEntry, isUndecodable, parseConfigList, type ConfigEntry } from './gitConfigEntries';
import { GUARD_KEY } from './gitEnvironment';
import { isNamedCommandKey } from './repositoryOverrides';

/** Runs git with the fixed safety settings. */
export type GitQuery = (args: readonly string[], cwd: string) => Promise<ProcessOutput>;

/** Stops the requested command; `output` is reported to the caller in its place. */
export class GitInspectionFailure extends Error {
  public constructor(public readonly output: ProcessOutput) {
    super(output.stderr);
  }
}

// git starts submodule commands with exactly these, whatever core.worktree says.
const SUBMODULE_OPTIONS = ['--git-dir=.git', '--work-tree=.'] as const;
const MAX_REPOSITORIES = 500;

/** Reads the configuration that applies in `cwd`. Listing configuration starts no program. */
export const readConfig = async (git: GitQuery, options: readonly string[], cwd: string): Promise<readonly ConfigEntry[]> => {
  const output = await git([...options, 'config', '--list', '-z', '--show-scope', '--includes'], cwd);
  if (output.exitCode !== 0) throw new GitInspectionFailure(output);
  const entries = parseConfigList(output.stdout);
  if (!entries.some(entry => entry.key === GUARD_KEY)) throw unsupported('Git 2.31 or later is required.');
  if (entries.some(isUnreadableCommand)) throw unsupported('A repository setting name is not valid UTF-8.');
  return entries;
};

/** Configuration of every populated submodule, nested ones included. */
export const readSubmoduleConfigs = async (
  git: GitQuery,
  options: readonly string[],
  cwd: string,
  root: readonly ConfigEntry[],
): Promise<readonly (readonly ConfigEntry[])[]> => {
  const top = await git([...options, 'rev-parse', '--show-toplevel'], cwd);
  if (top.exitCode !== 0) {
    // Outside a repository there is nothing to read; a repository that cannot say where it is stops here.
    if (root.some(isRepositoryEntry)) throw new GitInspectionFailure(top);
    return [];
  }
  return walk(git, await gitlinks(git, options, top.stdout.replace(/\r?\n$/, '')));
};

const walk = async (git: GitQuery, pending: readonly string[]): Promise<readonly (readonly ConfigEntry[])[]> => {
  const queue = [...pending];
  const visited = new Set<string>();
  const configs: (readonly ConfigEntry[])[] = [];
  for (let directory = queue.pop(); directory !== undefined; directory = queue.pop()) {
    const real = realpathSync(directory);
    if (visited.has(real)) continue;
    if (visited.add(real).size > MAX_REPOSITORIES) throw unsupported('Too many submodules to check.');
    configs.push(await readConfig(git, SUBMODULE_OPTIONS, directory));
    queue.push(...await gitlinks(git, SUBMODULE_OPTIONS, directory));
  }
  return configs;
};

// Directories of the submodules in the index that have a repository of their own.
const gitlinks = async (git: GitQuery, options: readonly string[], top: string): Promise<readonly string[]> => {
  const output = await git([...options, 'ls-files', '--stage', '-z'], top);
  if (output.exitCode !== 0) throw new GitInspectionFailure(output);
  return output.stdout.split('\0')
    .filter(record => record.startsWith('160000 '))
    .map(record => path.join(top, record.slice(record.indexOf('\t') + 1)))
    .filter(directory => existsSync(path.join(directory, '.git')));
};

const isUnreadableCommand = (entry: ConfigEntry): boolean =>
  isRepositoryEntry(entry) && isUndecodable(entry.key) && isNamedCommandKey(entry.key);

const unsupported = (reason: string): GitInspectionFailure => new GitInspectionFailure({
  stdout: '',
  stderr: `fatal: CodePrep did not run git in this repository. ${reason}`,
  exitCode: 128,
});
