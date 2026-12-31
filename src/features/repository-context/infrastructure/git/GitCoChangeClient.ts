import { posix, win32 } from 'node:path';
import type { RecommendationSourcePort } from '../../application/ports';
import { createRecommendation, type RecommendationRecord } from '../../domain/context-pack/Recommendation';
import type { Project } from '../../domain/Project';
import { includedPaths } from '../../../../shared/filesystem/projectExclusion';
import { nodeProcessRunner, type ProcessRunner } from '../search/RipgrepClient';
import { nameRecords } from './gitNameOutput';
import { oncePerRequest } from '../../../../shared/infrastructure/requestCache';

export type GitCoChange = Readonly<{ relativePath: string; count: number }>;

const DEFAULT_HISTORY_LIMIT = 50;
const COMMIT_HASH = /^[0-9a-f]{7,40}$/i;

export class GitCoChangeClient implements RecommendationSourcePort {
  public constructor(
    private readonly runner: ProcessRunner = nodeProcessRunner,
    private readonly historyLimit: number = DEFAULT_HISTORY_LIMIT,
  ) {}

  public async recommend(project: Project, relativePath: string): Promise<readonly RecommendationRecord[]> {
    const target = normalizeProjectPath(project.rootPath, relativePath);
    if (!target) return [];
    try {
      const output = await this.history(project.rootPath);
      if (output.exitCode !== 0) return [];
      const changed = parseGitCoChangeOutput(output.stdout, target, project.rootPath);
      const included = new Set(await includedPaths(project.rootPath, changed.map(item => item.relativePath)));
      return changed.filter(item => included.has(item.relativePath)).map(item => toRecommendation(project, item));
    } catch { return []; }
  }

  // The same history answers for every file, so one request reads it once.
  private history(rootPath: string) {
    return oncePerRequest(`gitLog:${this.historyLimit}:${rootPath}`,
      () => this.runner.run('git', gitArgs(this.historyLimit), rootPath));
  }
}

export const parseGitCoChangeOutput = (
  output: string,
  targetPath: string,
  rootPath: string,
): readonly GitCoChange[] => {
  const target = normalizeProjectPath(rootPath, targetPath);
  if (!target) return [];
  const counts = new Map<string, number>();
  for (const commit of nameRecords(output)) countCommit(commit, target, rootPath, counts);
  return [...counts.entries()]
    .map(([relativePath, count]) => ({ relativePath, count }))
    .sort((left, right) => right.count - left.count || compare(left.relativePath, right.relativePath));
};

const countCommit = (
  [header, ...files]: readonly string[],
  target: string,
  rootPath: string,
  counts: Map<string, number>,
): void => {
  if (!isValidCommitHeader(header)) return;
  const paths = files
    .map(path => normalizeProjectPath(rootPath, path))
    .filter((path): path is string => path !== undefined);
  if (!paths.includes(target)) return;
  for (const path of new Set(paths)) {
    if (path !== target && isDocumentPath(path)) counts.set(path, (counts.get(path) ?? 0) + 1);
  }
};

const isValidCommitHeader = (header: string | undefined): boolean =>
  header !== undefined && COMMIT_HASH.test(header);

const isDocumentPath = (path: string): boolean => /\.(?:md|markdown|mdx|rst|txt)$/i.test(path);

const toRecommendation = (project: Project, item: GitCoChange): RecommendationRecord => {
  const recommendation = createRecommendation({
    projectId: project.id,
    relativePath: item.relativePath,
    source: 'gitCoChange',
    score: item.count,
    detail: `Changed in ${item.count} shared commit(s)`,
  });
  if (!recommendation) throw new Error('Invalid Git recommendation.');
  return recommendation;
};

const gitArgs = (limit: number): readonly string[] => [
  '-c', 'core.quotepath=false', 'log', '-z', '--relative', '--no-diff-merges', '--name-only', '--format=%x01%H',
  '--max-count', String(validLimit(limit)),
];

const validLimit = (limit: number): number => Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_HISTORY_LIMIT;

const normalizeProjectPath = (rootPath: string, candidate: string): string | undefined => {
  const normalized = candidate.replace(/\\/g, '/').trim();
  if (!normalized || normalized === '.' || win32.isAbsolute(normalized)) return undefined;
  const windows = win32.isAbsolute(rootPath);
  const root = windows ? win32.resolve(rootPath) : posix.resolve(rootPath);
  const absolute = windows ? win32.resolve(root, normalized) : posix.resolve(root, normalized);
  const relation = windows ? win32.relative(root, absolute) : posix.relative(root, absolute);
  if (relation.startsWith('..') || (windows ? win32.isAbsolute(relation) : posix.isAbsolute(relation))) return undefined;
  return relation.replace(/\\/g, '/');
};

const compare = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;