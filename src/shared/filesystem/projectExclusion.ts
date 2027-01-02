/*
 * Copyright 2026 CodePrep Contributors
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_EXCLUDED_PATTERNS } from './defaultExcludes';
import { isSensitivePath } from './sensitivePath';
import { GitignoreMatcher } from './GitignoreMatcher';
import { tryGitIgnoreFilter, type IgnoreFilter } from './gitIgnoredFiles';
import { NO_TRACKED_BUILD_PATHS, trackedBuildPaths, type TrackedBuildPaths } from './gitTrackedBuildFiles';

export type IsExcluded = (relativePath: string, isDirectory?: boolean) => boolean;

export type ExclusionOptions = Readonly<{
  root: string;
  useGitignore?: boolean;
  extraPatterns?: readonly string[];
  /** For workspaces node:fs cannot read. */
  readGitignore?: () => Promise<readonly string[]>;
}>;

/** The patterns without the `build` folder rule, when git tracks files there: rules for tools that prune by name. */
export const keepingTrackedBuild = (patterns: readonly string[], tracked: TrackedBuildPaths): readonly string[] =>
  tracked.size === 0 ? patterns : patterns.filter((pattern) => pattern !== 'build/');

/** The default excludes and the given patterns. The `build` rule does not apply to the `tracked` paths. */
export function patternExclusion(
  extraPatterns: readonly string[] = [],
  tracked: TrackedBuildPaths = NO_TRACKED_BUILD_PATHS,
): IsExcluded {
  const patterns = [...DEFAULT_EXCLUDED_PATTERNS, ...extraPatterns];
  const byName = new GitignoreMatcher(patterns);
  const inTracked = new GitignoreMatcher(keepingTrackedBuild(patterns, tracked));
  return (path, isDirectory = false) =>
    isSensitivePath(path) || (tracked.has(path) ? inTracked : byName).isIgnored(path, isDirectory);
}

/** .gitignore alone: git's answer, or our own matching of the root .gitignore when git cannot. */
export async function gitignoreExclusion(options: ExclusionOptions): Promise<IsExcluded> {
  if (options.useGitignore === false) return () => false;
  const fromGit: IgnoreFilter | undefined = await tryGitIgnoreFilter(options.root);
  if (fromGit) return (path, isDirectory = false) => fromGit(isDirectory ? `${path}/` : path);
  const lines = await (options.readGitignore ?? (() => readRootGitignore(options.root)))();
  const matcher = new GitignoreMatcher(lines);
  return (path, isDirectory = false) => matcher.isIgnored(path, isDirectory);
}

/** The one answer to "is this file left out?". Build it once per operation. */
export async function createExclusion(options: ExclusionOptions): Promise<IsExcluded> {
  const byPattern = patternExclusion(options.extraPatterns, await trackedBuildPaths(options.root));
  const byGitignore = await gitignoreExclusion(options);
  return (path, isDirectory) => byPattern(path, isDirectory) || byGitignore(path, isDirectory);
}

/** For paths that do not come from a listing, such as git's history: the same judge has the last word. */
export async function includedPaths(root: string, paths: readonly string[]): Promise<readonly string[]> {
  if (paths.length === 0) return paths;
  const isExcluded = await createExclusion({ root });
  return paths.filter((path) => !isExcluded(path));
}

async function readRootGitignore(root: string): Promise<readonly string[]> {
  try {
    return (await readFile(join(root, '.gitignore'), 'utf8')).split(/\r?\n/);
  } catch {
    return [];
  }
}
