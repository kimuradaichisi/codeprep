import type { AnalysisWarning, GitHistoryPort } from '../../application/ports';
import type { Project } from '../../domain/Project';
import { includedPaths } from '../../../../shared/filesystem/projectExclusion';
import { nodeProcessRunner, type ProcessRunner } from '../search/RipgrepClient';
import { nameRecords } from './gitNameOutput';

export class GitHistoryReader implements GitHistoryPort {
  public constructor(private readonly runner: ProcessRunner = nodeProcessRunner) {}

  public async getCommitPaths(project: Project, ref: string) {
    try {
      const [show, prefix] = await Promise.all([
        this.git(project, showArgs(ref)),
        this.git(project, ['rev-parse', '--show-prefix']),
      ]);
      const paths = parseCommitPaths(show, prefix.replace(/\r?\n$/, ''));
      return { paths: await includedPaths(project.rootPath, paths) };
    } catch {
      return { paths: [], warning: gitFailureWarning(project) };
    }
  }

  private async git(project: Project, args: readonly string[]): Promise<string> {
    const output = await this.runner.run('git', args, project.rootPath);
    if (output.exitCode !== 0) throw new Error(output.stderr);
    return output.stdout;
  }
}

// The ref is user input: after --end-of-options, git never reads it as an option.
// No path limit: it would make git leave out the side of a merge that did not change the result.
// --relative would not strip the folder from the paths of a merge commit, so the prefix is taken off here.
const showArgs = (ref: string): readonly string[] =>
  ['-c', 'core.quotepath=false', 'show', '-z', '--no-relative', '--format=%x01', '--name-only', '--end-of-options', ref, '--'];

/** The prefix is the opened folder below the repository root. Files outside it are left out. */
export const parseCommitPaths = (output: string, prefix = ''): readonly string[] =>
  [...new Set(nameRecords(output).flat().filter(path => path.startsWith(prefix)).map(path => path.slice(prefix.length)))];

const gitFailureWarning = (project: Project): AnalysisWarning => ({
  kind: 'gitFailure', projectId: project.id, message: 'Git commit paths could not be read.',
});
