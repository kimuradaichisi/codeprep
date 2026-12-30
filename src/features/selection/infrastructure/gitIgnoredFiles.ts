/*
 * Copyright 2026 CodePrep Contributors
 */
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { runGit } from '../../../shared/infrastructure/git/safeGit';

export type IgnoreFilter = (relativePath: string) => boolean;

const LIST_IGNORED = [
  '-c', 'core.quotepath=false', '-c', 'safe.directory=*',
  'ls-files', '-o', '-i', '--exclude-standard', '--directory', '-z',
];

/** What git ignores under the root, or undefined when git cannot answer. */
export async function tryGitIgnoreFilter(root: string): Promise<IgnoreFilter | undefined> {
  try {
    await access(join(root, '.git'));
    const output = await runGit(LIST_IGNORED, root);
    return output.exitCode === 0 ? toFilter(output.stdout.split('\0').filter(Boolean)) : undefined;
  } catch {
    return undefined;
  }
}

// An ignored directory is listed once, with a trailing slash, instead of each file inside it.
function toFilter(entries: readonly string[]): IgnoreFilter {
  const files = new Set(entries.filter((entry) => !entry.endsWith('/')));
  const directories = entries.filter((entry) => entry.endsWith('/'));
  return (path) => files.has(path) || directories.some((directory) => path.startsWith(directory));
}
