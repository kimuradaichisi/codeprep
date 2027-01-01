import { existsSync, realpathSync } from 'node:fs';
import * as path from 'node:path';
import type {
  AnalysisWarning,
  GitMetadata,
  GitMetadataPort,
} from '../../application/ports';
import { includedPaths } from '../../../../shared/filesystem/projectExclusion';
import type { Project } from '../../domain/Project';
import { nodeProcessRunner, type ProcessRunner } from '../search/RipgrepClient';

const RECENT_COMMIT_LIMIT = 100;

export class GitMetadataClient implements GitMetadataPort {
  public constructor(private readonly runner: ProcessRunner = nodeProcessRunner) {}

  public async getMetadata(project: Project): Promise<GitMetadata> {
    // One side may fail without the other: what could be read is kept.
    const [modified, recent] = await Promise.all([
      readIncluded(project, gitStatus(project, this.runner)),
      readIncluded(project, gitLog(project, this.runner)),
    ]);
    const metadata = { modifiedPaths: modified ?? [], recentPaths: recent ?? [] };
    // A folder that Git does not manage has nothing to read, which is not a failure.
    const failed = !(modified && recent) && isUnderGit(actualFolder(project.rootPath));
    return failed ? { ...metadata, warning: gitFailureWarning(project) } : metadata;
  }
}

// Git searches from where a link leads. A path that cannot be resolved is searched as it is written.
const actualFolder = (folder: string): string => {
  try {
    return realpathSync(folder);
  } catch {
    return folder;
  }
};

// Looks for the entry itself: a `.git` that is broken still marks a folder that should be readable.
const isUnderGit = (folder: string): boolean => {
  if (existsSync(path.join(folder, '.git'))) return true;
  const parent = path.dirname(folder);
  return parent !== folder && isUnderGit(parent);
};

const readIncluded = async (project: Project, read: Promise<readonly string[]>): Promise<readonly string[] | undefined> => {
  try {
    return await includedPaths(project.rootPath, await read);
  } catch {
    return undefined;
  }
};

/** Reads "status --porcelain -z". The prefix is the opened folder below the repository root. */
export const parseGitStatus = (output: string, prefix = ''): readonly string[] => {
  const entries = output.split('\0');
  const paths: string[] = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index] ?? '';
    paths.push(entry.slice(3 + prefix.length));
    // A rename or copy is followed by the old name, which no longer is a changed file.
    if (/^.?[RC]/.test(entry.slice(0, 2))) index++;
  }
  return uniqueLines(paths);
};

/** Reads "log -z --name-only --format=". */
export const parseGitLog = (output: string): readonly string[] => uniqueLines(output.split('\0'));

const STATUS_ARGS = ['-c', 'core.quotepath=false', 'status', '--porcelain', '-z', '--untracked-files=all', '--', '.'];

const gitStatus = async (project: Project, runner: ProcessRunner): Promise<readonly string[]> => {
  const [status, prefix] = await Promise.all([
    gitOutput(project, runner, STATUS_ARGS),
    gitOutput(project, runner, ['rev-parse', '--show-prefix']),
  ]);
  return parseGitStatus(status, prefix.trim());
};

const gitOutput = async (project: Project, runner: ProcessRunner, args: readonly string[]): Promise<string> => {
  const output = await runner.run('git', args, project.rootPath);
  if (output.exitCode !== 0) throw new Error(output.stderr);
  return output.stdout;
};

const LOG_ARGS = [
  '-c', 'core.quotepath=false', 'log', `--max-count=${RECENT_COMMIT_LIMIT}`,
  '-z', '--relative', '--no-diff-merges', '--name-only', '--format=',
];

const gitLog = async (project: Project, runner: ProcessRunner): Promise<readonly string[]> => {
  const output = await runner.run('git', LOG_ARGS, project.rootPath);
  if (output.exitCode === 0) return parseGitLog(output.stdout);
  // Before the first commit there is no history, which is not a failure. Exit 1 means HEAD names no commit.
  const head = await runner.run('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], project.rootPath);
  if (head.exitCode !== 1) throw new Error(output.stderr);
  return [];
};

const uniqueLines = (lines: readonly string[]): readonly string[] =>
  [...new Set(lines.filter(Boolean))];

const gitFailureWarning = (project: Project): AnalysisWarning => ({
  kind: 'gitFailure',
  projectId: project.id,
  message: 'Git metadata could not be read.',
});

