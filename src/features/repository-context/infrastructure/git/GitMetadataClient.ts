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
    try {
      const [status, log] = await Promise.all([
        gitStatus(project, this.runner),
        gitLog(project, this.runner),
      ]);
      const [modifiedPaths, recentPaths] = await Promise.all([
        includedPaths(project.rootPath, status),
        includedPaths(project.rootPath, parseGitLog(log)),
      ]);
      return { modifiedPaths, recentPaths };
    } catch {
      return { modifiedPaths: [], recentPaths: [], warning: gitFailureWarning(project) };
    }
  }
}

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

export const parseGitLog = (output: string): readonly string[] =>
  uniqueLines(output.split(/\r?\n/).map(line => line.trim()));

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

const gitLog = async (project: Project, runner: ProcessRunner): Promise<string> => {
  const output = await runner.run('git', ['-c', 'core.quotepath=false', 'log', `--max-count=${RECENT_COMMIT_LIMIT}`, '--name-only', '--format='], project.rootPath);
  if (output.exitCode !== 0) throw new Error(output.stderr);
  return output.stdout;
};

const uniqueLines = (lines: readonly string[]): readonly string[] =>
  [...new Set(lines.filter(Boolean))];

const gitFailureWarning = (project: Project): AnalysisWarning => ({
  kind: 'gitFailure',
  projectId: project.id,
  message: 'Git metadata could not be read.',
});

