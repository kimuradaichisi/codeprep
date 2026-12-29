/*
 * Copyright 2026 CodePrep Contributors
 */
import { toPosixPath } from '../../../../shared/path/pathNormalization';
import { compareStringCodePoint } from './analysisOrdering';

const directoriesOf = (path: string): readonly string[] => toPosixPath(path).split('/').slice(0, -1);

/** How many leading directories `path` shares with the analyzed file. */
export function sharedDirectoryDepth(targetPath: string, path: string): number {
  const target = directoriesOf(targetPath);
  const other = directoriesOf(path);
  const differs = target.findIndex((directory, i) => directory !== other[i]);
  return differs === -1 ? target.length : differs;
}

/** Orders paths nearest to the analyzed file first, then by code point. */
export function compareByProximity(targetPath: string): (a: string, b: string) => number {
  return (a, b) =>
    sharedDirectoryDepth(targetPath, b) - sharedDirectoryDepth(targetPath, a) ||
    compareStringCodePoint(toPosixPath(a), toPosixPath(b));
}
