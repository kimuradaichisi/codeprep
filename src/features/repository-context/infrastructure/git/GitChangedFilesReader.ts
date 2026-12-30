import { includedPaths } from '../../../../shared/filesystem/projectExclusion';
import { nodeProcessRunner, type ProcessRunner } from '../search/RipgrepClient';

export type ChangedFilesMode = 'working' | 'base';

export type ChangedFilesQuery = Readonly<{ mode: ChangedFilesMode; baseRef?: string }>;

export type ChangedFilesResult = Readonly<{ paths: readonly string[]; comparedTo: string }>;

type ResolvedRef = Readonly<{ sha: string; label: string }>;

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const BASE_CANDIDATES = ['main', 'master', 'origin/main', 'origin/master'] as const;
const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

export const isSafeGitRef = (value: string): boolean => SAFE_REF.test(value) && !value.includes('..');

export const splitNulSeparated = (output: string): readonly string[] =>
  output.split('\0').map(path => path.trim()).filter(path => path.length > 0);

export class GitChangedFilesReader {
  public constructor(private readonly runner: ProcessRunner = nodeProcessRunner) {}

  public async list(root: string, query: ChangedFilesQuery): Promise<ChangedFilesResult> {
    const ref = query.mode === 'base' ? await this.mergeBase(root, query.baseRef) : await this.headOrEmpty(root);
    const [changed, untracked] = await Promise.all([
      this.git(root, ['diff', '--name-only', '--relative', '-z', '--diff-filter=d', ref.sha]),
      this.git(root, ['ls-files', '--others', '--exclude-standard', '-z']),
    ]);
    const paths = [...new Set([...splitNulSeparated(changed), ...splitNulSeparated(untracked)])].sort();
    return { paths: await includedPaths(root, paths), comparedTo: ref.label };
  }

  private async git(root: string, args: readonly string[]): Promise<string> {
    const result = await this.runner.run('git', ['-c', 'core.quotepath=false', ...args], root);
    if (result.exitCode !== 0) throw new Error(gitErrorMessage(result.stderr));
    return result.stdout;
  }

  private async tryResolve(root: string, ref: string): Promise<string | undefined> {
    const result = await this.runner.run('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root);
    return result.exitCode === 0 ? result.stdout.trim() : undefined;
  }

  private async headOrEmpty(root: string): Promise<ResolvedRef> {
    const sha = await this.tryResolve(root, 'HEAD');
    return sha ? { sha, label: 'HEAD' } : { sha: EMPTY_TREE, label: 'empty tree (no commits)' };
  }

  private async mergeBase(root: string, baseRef: string | undefined): Promise<ResolvedRef> {
    const base = baseRef ? requireSafeRef(baseRef) : await this.detectBase(root);
    const sha = (await this.git(root, ['merge-base', 'HEAD', base])).trim();
    return { sha, label: base };
  }

  private async detectBase(root: string): Promise<string> {
    for (const candidate of BASE_CANDIDATES) {
      if (await this.tryResolve(root, candidate)) return candidate;
    }
    throw new Error('No base branch was found (main / master). Enter a base branch name.');
  }
}

const requireSafeRef = (value: string): string => {
  const trimmed = value.trim();
  if (!isSafeGitRef(trimmed)) throw new Error(`Invalid base branch name: ${value}`);
  return trimmed;
};

const gitErrorMessage = (stderr: string): string => {
  if (/not a git repository/i.test(stderr)) return 'This project is not a git repository.';
  const firstLine = stderr.split(/\r?\n/).find(line => line.trim().length > 0);
  return firstLine ? `Git command failed: ${firstLine.trim()}` : 'Git command failed.';
};
