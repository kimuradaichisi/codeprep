import { existsSync } from 'fs';
import type {
  AnalysisWarning,
  RipgrepPort,
  RipgrepResult,
} from '../../application/ports';
import type { Project } from '../../domain/Project';
import { runGit } from '../../../../shared/infrastructure/git/safeGit';
import { createExclusion } from '../../../../shared/filesystem/projectExclusion';
import { resolveExecutable } from '../../../../shared/infrastructure/process/resolveExecutable';
import { spawnProcess, type ProcessOutput } from '../../../../shared/infrastructure/process/spawnProcess';
import { parseRipgrepJson } from './RipgrepJsonParser';

export type { ProcessOutput };

export type ProcessRunner = Readonly<{
  run(command: string, args: readonly string[], cwd: string): Promise<ProcessOutput>;
}>;

export const nodeProcessRunner: ProcessRunner = { run: runProcess };

export class RipgrepClient implements RipgrepPort {
  public constructor(
    private readonly runner: ProcessRunner = nodeProcessRunner,
    private readonly excludes: readonly string[] = [],
  ) {}

  public async search(project: Project, query: string, contextLines: number): Promise<RipgrepResult> {
    try {
      const excludes = [...this.excludes, ...(project.excludePatterns ?? [])];
      const output = await this.runner.run('rg', rgArgs(query, contextLines, excludes), project.rootPath);
      return await leaveOutExcluded(project, toRipgrepResult(project, output));
    } catch (error) {
      // spawn also reports ENOENT when the working directory does not exist; rg is not missing then.
      const missing = isMissingRgError(error) && existsSync(project.rootPath);
      const warning = missing ? missingRgWarning(project) : rgFailureWarning(project);
      return { matches: [], warning };
    }
  }
}

const rgArgs = (
  query: string,
  contextLines: number,
  excludes: readonly string[],
): readonly string[] => [
  '--json',
  '--context',
  String(contextLines),
  '--hidden',
  ...excludes.flatMap(exclude => ['--glob', `!${exclude}`]),
  '--',
  query,
];

const toRipgrepResult = (project: Project, output: ProcessOutput): RipgrepResult => {
  if (output.exitCode <= 1) return { matches: parseRipgrepJson(output.stdout) };
  return { matches: [], warning: rgFailureWarning(project) };
};

// rg has its own idea of what to skip (--hidden reads .env), so the shared judge has the last word.
async function leaveOutExcluded(project: Project, result: RipgrepResult): Promise<RipgrepResult> {
  if (result.matches.length === 0) return result;
  const isExcluded = await createExclusion({ root: project.rootPath });
  return { ...result, matches: result.matches.filter((match) => !isExcluded(match.relativePath)) };
}

const missingRgWarning = (project: Project): AnalysisWarning => ({
  kind: 'missingRg',
  projectId: project.id,
  message: 'Ripgrep is not available.',
});

const rgFailureWarning = (project: Project): AnalysisWarning => ({
  kind: 'rgFailure',
  projectId: project.id,
  message: 'Ripgrep search could not be completed.',
});

// git never starts directly: runGit keeps the analyzed repository's configuration from running commands.
async function runProcess(
  command: string,
  args: readonly string[],
  cwd: string,
): Promise<ProcessOutput> {
  if (command === 'git') return runGit(args, cwd);
  return spawnProcess(resolveExecutable(command, cwd), args, { cwd });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const isMissingRgError = (error: unknown): boolean =>
  isRecord(error) && error.code === 'ENOENT';



