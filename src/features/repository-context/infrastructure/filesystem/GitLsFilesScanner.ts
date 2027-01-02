import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { ListProjectFilesOptions } from './ProjectFileTree';
import { patternExclusion } from '../../../../shared/filesystem/projectExclusion';
import { trackedBuildPaths, type TrackedBuildPaths } from '../../../../shared/filesystem/gitTrackedBuildFiles';
import { toPosixPath, isTemporaryOrEditorFile } from '../../../../shared/path/pathNormalization';
import { runGit } from '../../../../shared/infrastructure/git/safeGit';

export type GitProcessResult = Readonly<{ stdout: string; exitCode: number }>;

export type GitProcessRunner = Readonly<{
  run(command: string, args: readonly string[], cwd: string, signal?: AbortSignal): Promise<GitProcessResult>;
}>;

export const defaultGitRunner: GitProcessRunner = {
  run: (_command, args, cwd, signal) => runGit(args, cwd, signal),
};

const GIT_ARGS = ['-c', 'core.quotepath=false', '-c', 'safe.directory=*', 'ls-files', '-c', '-o', '--exclude-standard'];

export const tryListGitFiles = async (
  rootPath: string,
  options?: ListProjectFilesOptions,
  runner: GitProcessRunner = defaultGitRunner
): Promise<readonly string[] | undefined> => {
  if (options?.useGitignore === false || options?.signal?.aborted) return undefined;
  if (!await hasGitDir(rootPath)) return undefined;
  try {
    const result = await runner.run('git', GIT_ARGS, rootPath, options?.signal);
    if (result.exitCode !== 0 || options?.signal?.aborted) return undefined;
    return parseGitFiles(result.stdout, await trackedBuildPaths(rootPath), options);
  } catch {
    return undefined;
  }
};

async function hasGitDir(rootPath: string): Promise<boolean> {
  try {
    await access(join(rootPath, '.git'));
    return true;
  } catch {
    return false;
  }
}

function parseGitFiles(stdout: string, tracked: TrackedBuildPaths, options?: ListProjectFilesOptions): readonly string[] {
  const isExcluded = patternExclusion([], tracked);
  const lines = stdout.split(/\r?\n/);
  const files: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || isExcluded(trimmed) || isTemporaryOrEditorFile(trimmed)) continue;
    files.push(toPosixPath(trimmed));
  }
  options?.onProgress?.(files.length);
  return files.sort((a, b) => a.localeCompare(b));
}
