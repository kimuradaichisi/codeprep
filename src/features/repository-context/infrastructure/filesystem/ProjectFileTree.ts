// src/features/repository-context/infrastructure/filesystem/ProjectFileTree.ts
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Dirent } from 'node:fs';
import { createExclusion, type IsExcluded } from '../../../../shared/filesystem/projectExclusion';
import { tryListGitFiles } from './GitLsFilesScanner';
import { isTemporaryOrEditorFile } from '../../../../shared/path/pathNormalization';

export type ListProjectFilesOptions = Readonly<{
  useGitignore?: boolean;
  signal?: AbortSignal;
  onProgress?: (count: number) => void;
}>;

type WalkContext = Readonly<{
  root: string;
  isExcluded: IsExcluded;
  options?: ListProjectFilesOptions;
  state: { count: number };
}>;

export const listProjectFiles = async (
  root: string,
  options?: boolean | ListProjectFilesOptions
): Promise<readonly string[]> => {
  const opts = resolveOptions(options);
  if (opts.useGitignore !== false && !opts.signal?.aborted) {
    const gitFiles = await tryListGitFiles(root, opts);
    if (gitFiles !== undefined) return gitFiles;
  }
  const isExcluded = await createExclusion({ root, useGitignore: opts.useGitignore });
  const context: WalkContext = { root, isExcluded, options: opts, state: { count: 0 } };
  const files = await walkDirectory(root, '', context, 0);
  return [...files].sort((left, right) => left.localeCompare(right));
};

function resolveOptions(options?: boolean | ListProjectFilesOptions): ListProjectFilesOptions {
  if (options === undefined || options === null) return { useGitignore: true };
  return typeof options === 'boolean' ? { useGitignore: options } : options;
}

async function walkDirectory(
  current: string,
  currentRel: string,
  context: WalkContext,
  depth: number
): Promise<readonly string[]> {
  if (context.options?.signal?.aborted || depth > 30) return [];
  const entries = await readSafeEntries(current);
  const files: string[] = [];
  const dirs: { name: string; full: string; rel: string }[] = [];

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const rel = currentRel ? `${currentRel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!context.isExcluded(rel, true)) {
        dirs.push({ name: entry.name, full: join(current, entry.name), rel });
      }
    } else if (entry.isFile() && !context.isExcluded(rel) && !isTemporaryOrEditorFile(entry.name)) {
      files.push(rel);
      notifyProgress(context);
    }
  }

  const subResults = await Promise.all(
    dirs.map((d) => walkDirectory(d.full, d.rel, context, depth + 1))
  );
  return [...files, ...subResults.flat()];
}

async function readSafeEntries(dir: string): Promise<readonly Dirent[]> {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function notifyProgress(context: WalkContext): void {
  context.state.count++;
  if (context.options?.onProgress && (context.state.count % 10 === 0 || context.state.count <= 20)) {
    context.options.onProgress(context.state.count);
  }
}
