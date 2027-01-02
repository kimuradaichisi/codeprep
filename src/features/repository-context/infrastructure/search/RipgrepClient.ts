import { existsSync } from 'fs';
import type {
  AnalysisWarning,
  RipgrepOutput,
  RipgrepPort,
  RipgrepResult,
} from '../../application/ports';
import type { Project } from '../../domain/Project';
import { runGit } from '../../../../shared/infrastructure/git/safeGit';
import { createExclusion, keepingTrackedBuild } from '../../../../shared/filesystem/projectExclusion';
import { trackedBuildPaths } from '../../../../shared/filesystem/gitTrackedBuildFiles';
import { resolveExecutable } from '../../../../shared/infrastructure/process/resolveExecutable';
import { spawnProcess, type ProcessOutput } from '../../../../shared/infrastructure/process/spawnProcess';
import { MAX_MATCHES_PER_FILE, parseRipgrepFiles, parseRipgrepJson } from './RipgrepJsonParser';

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

  public async search(
    project: Project,
    query: string,
    contextLines: number,
    report: RipgrepOutput = 'lines',
  ): Promise<RipgrepResult> {
    try {
      const named = [...this.excludes, ...(project.excludePatterns ?? [])];
      // rg prunes by name: a tracked build folder has to be searched, and leaveOutExcluded drops the untracked files.
      const excludes = keepingTrackedBuild(named, await trackedBuildPaths(project.rootPath));
      const args = rgArgs(query, reportArgs(report, contextLines), excludes);
      const output = await this.runner.run('rg', args, project.rootPath);
      return reportTruncation(project, await leaveOutExcluded(project, toRipgrepResult(project, output, report)));
    } catch (error) {
      // spawn also reports ENOENT when the working directory does not exist; rg is not missing then.
      const missing = isMissingRgError(error) && existsSync(project.rootPath);
      const warning = missing ? missingRgWarning(project) : rgFailureWarning(project);
      return { matches: [], warning };
    }
  }
}

const reportArgs = (report: RipgrepOutput, contextLines: number): readonly string[] =>
  report === 'files'
    ? ['--files-with-matches', '--null']
    : ['--json', '--context', String(contextLines), '--max-count', String(MAX_MATCHES_PER_FILE + 1)];

const rgArgs = (
  query: string,
  report: readonly string[],
  excludes: readonly string[],
): readonly string[] => [
  ...report,
  '--hidden',
  ...excludes.flatMap(exclude => ['--glob', `!${exclude}`]),
  '--',
  query,
];

const toRipgrepResult = (project: Project, output: ProcessOutput, report: RipgrepOutput): RipgrepResult => {
  if (output.exitCode > 1) return { matches: [], warning: rgFailureWarning(project) };
  const parse = report === 'files' ? parseRipgrepFiles : parseRipgrepJson;
  return { matches: parse(output.stdout) };
};

// rg has its own idea of what to skip (--hidden reads .env), so the shared judge has the last word.
async function leaveOutExcluded(project: Project, result: RipgrepResult): Promise<RipgrepResult> {
  if (result.matches.length === 0) return result;
  const isExcluded = await createExclusion({ root: project.rootPath });
  return { ...result, matches: result.matches.filter((match) => !isExcluded(match.relativePath)) };
}

// Told after exclusion, so that a file the caller never sees is not mentioned.
const reportTruncation = (project: Project, result: RipgrepResult): RipgrepResult => {
  const cut = result.matches.filter((match) => match.truncated);
  if (cut.length === 0) return result;
  return { ...result, warning: matchLimitWarning(project, cut.length, cut[0]!.relativePath) };
};

const matchLimitWarning = (project: Project, files: number, example: string): AnalysisWarning => ({
  kind: 'matchLimit',
  projectId: project.id,
  message: `Only the first ${MAX_MATCHES_PER_FILE} matching lines of a file were searched; more were left out in ${files} file(s), such as ${example}.`,
});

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



