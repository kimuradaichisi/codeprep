import type { AnalysisWarning, GitHistoryPort } from '../../application/ports';
import type { Project } from '../../domain/Project';
import { includedPaths } from '../../../../shared/filesystem/projectExclusion';
import { nodeProcessRunner, type ProcessRunner } from '../search/RipgrepClient';

export class GitHistoryReader implements GitHistoryPort {
  public constructor(private readonly runner: ProcessRunner = nodeProcessRunner) {}

  public async getCommitPaths(project: Project, ref: string) {
    try {
      // The ref is user input: after --end-of-options, git never reads it as an option.
      const args = ['-c', 'core.quotepath=false', 'show', '--format=', '--name-only', '--end-of-options', ref];
      const output = await this.runner.run('git', args, project.rootPath);
      if (output.exitCode !== 0) throw new Error(output.stderr);
      return { paths: await includedPaths(project.rootPath, parseCommitPaths(output.stdout)) };
    } catch {
      return { paths: [], warning: gitFailureWarning(project) };
    }
  }
}

export const parseCommitPaths = (output: string): readonly string[] =>
  [...new Set(output.split(/\r?\n/).map(path => path.trim()).filter(Boolean))];

const gitFailureWarning = (project: Project): AnalysisWarning => ({
  kind: 'gitFailure', projectId: project.id, message: 'Git commit paths could not be read.',
});
