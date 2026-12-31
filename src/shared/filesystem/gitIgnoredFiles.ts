/*
 * Copyright 2026 CodePrep Contributors
 */
import { runGit } from '../infrastructure/git/safeGit';
import { oncePerRequest } from '../infrastructure/requestCache';

export type IgnoreFilter = (relativePath: string) => boolean;

const LIST_IGNORED = [
  '-c', 'core.quotepath=false', '-c', 'safe.directory=*',
  'ls-files', '-o', '-i', '--exclude-standard', '--directory', '-z',
];

/** What git ignores under the root, or undefined when git cannot answer. Asked once per request. */
export const tryGitIgnoreFilter = (root: string): Promise<IgnoreFilter | undefined> =>
  oncePerRequest(`gitIgnore:${root}`, () => loadGitIgnoreFilter(root));

async function loadGitIgnoreFilter(root: string): Promise<IgnoreFilter | undefined> {
  try {
    // Asked from the opened folder, so that a folder below the repository root gets git's answer too.
    const output = await runGit(LIST_IGNORED, root);
    if (output.exitCode !== 0) return undefined;
    const entries = output.stdout.split('\0').filter(Boolean);
    // "./" means the opened folder is itself ignored: opening it is a request to read it.
    return entries.includes('./') ? undefined : toFilter(entries);
  } catch {
    return undefined;
  }
}

// An ignored directory is listed once, with a trailing slash, instead of each file inside it.
function toFilter(entries: readonly string[]): IgnoreFilter {
  const files = new Set(entries.filter((entry) => !entry.endsWith('/')));
  const directories = new Set(entries.filter((entry) => entry.endsWith('/')));
  return (path) => files.has(path) || ancestors(path).some((directory) => directories.has(directory));
}

// "a/b/c" -> "a/", "a/b/"; a trailing slash of the path itself is kept, so "dir/" matches "dir/".
function ancestors(path: string): readonly string[] {
  return [...path.matchAll(/\//g)].map((slash) => path.slice(0, (slash.index ?? 0) + 1));
}
