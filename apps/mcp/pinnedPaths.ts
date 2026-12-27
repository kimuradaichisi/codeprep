/*
 * Copyright 2026 CodePrep Contributors
 */
import { stat } from 'fs/promises';
import { resolve } from 'path';
import { PathSecurityError, validateSafeRelativePaths } from './security';
import type { Project } from '../../src/features/repository-context/domain/Project';
import type { ProjectFilePort } from '../../src/features/repository-context/application/ports';
import { isIgnoredCandidate } from '../../src/features/repository-context/domain/discovery/EntryPointCandidateScorer';

/** A file named by the caller that cannot be used. Shared by the CLI and MCP adapters. */
export class PinnedPathError extends Error {
  constructor(public readonly reason: 'invalid' | 'not_found', message: string) {
    super(message);
    this.name = 'PinnedPathError';
  }
}

/** Workspace-relative paths of existing files inside the workspace. */
export async function resolveExistingFiles(root: string, paths: readonly string[]): Promise<string[]> {
  const relative = await validateSafeRelativePaths(root, paths).catch((err: unknown) => {
    if (err instanceof PathSecurityError) throw new PinnedPathError('invalid', err.message);
    throw err;
  });
  for (const rel of relative) await assertFile(root, rel);
  return relative;
}

/** Like `resolveExistingFiles`, and every file must be able to appear among the candidates. */
export async function resolvePinnedPaths(
  project: Project,
  files: ProjectFilePort | undefined,
  paths: readonly string[],
  limit = 10
): Promise<readonly string[]> {
  const pins = Array.from(new Set(await resolveExistingFiles(project.rootPath, paths)));
  if (pins.length > limit) {
    throw new PinnedPathError('invalid', `${pins.length} files were specified, but at most ${limit} candidates are returned.`);
  }
  const listed = files ? new Set((await files.list(project)).map((f) => f.relativePath)) : undefined;
  const excluded = pins.find((p) => isIgnoredCandidate(p) || (listed !== undefined && !listed.has(p)));
  if (excluded) throw new PinnedPathError('invalid', `File is excluded from repository analysis: ${excluded}`);
  return Object.freeze(pins);
}

async function assertFile(root: string, rel: string): Promise<void> {
  const info = await stat(resolve(root, rel)).catch(() => undefined);
  if (!info) throw new PinnedPathError('not_found', `File not found: ${rel}`);
  if (!info.isFile()) throw new PinnedPathError('invalid', `Not a file: ${rel}`);
}
