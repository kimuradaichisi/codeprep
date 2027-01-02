/*
 * Copyright 2026 CodePrep Contributors
 */
import { runGit } from '../infrastructure/git/safeGit';
import { oncePerRequest } from '../infrastructure/requestCache';

/**
 * A `build` folder is left out as build output, unless git tracks what is in it: then it is source.
 * These are the tracked files under a `build` folder, and the folders that lead to them.
 */
export type TrackedBuildPaths = ReadonlySet<string>;

export const NO_TRACKED_BUILD_PATHS: TrackedBuildPaths = new Set<string>();

const LIST_TRACKED = [
  '-c', 'core.quotepath=false', '-c', 'safe.directory=*',
  'ls-files', '-c', '-z', '--', ':(glob)**/build/**',
];

/** Empty when git cannot answer, so a folder git does not manage keeps the name rule. Asked once per request. */
export const trackedBuildPaths = (root: string): Promise<TrackedBuildPaths> =>
  oncePerRequest(`gitBuild:${root}`, () => load(root));

async function load(root: string): Promise<TrackedBuildPaths> {
  try {
    // Asked from the opened folder: the paths are relative to it, as the callers' are.
    const output = await runGit(LIST_TRACKED, root);
    if (output.exitCode !== 0) return NO_TRACKED_BUILD_PATHS;
    return new Set(output.stdout.split('\0').filter(Boolean).flatMap(withFolders));
  } catch {
    return NO_TRACKED_BUILD_PATHS;
  }
}

// "a/build/x.ts" -> "a", "a/build", "a/build/x.ts"
const withFolders = (file: string): readonly string[] => [
  ...[...file.matchAll(/\//g)].map((slash) => file.slice(0, slash.index)),
  file,
];
