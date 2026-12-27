/*
 * Copyright 2026 CodePrep Contributors
 */
import { CliError, CLI_EXIT_CODES, invalidArgument } from './errors/cliError';
import { PinnedPathError, resolveExistingFiles, resolvePinnedPaths } from '../mcp/pinnedPaths';
import type { RepositoryContextContainer } from '../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

export async function resolveCliPins(
  container: RepositoryContextContainer,
  files: readonly string[] | undefined,
  limit?: number
): Promise<readonly string[] | undefined> {
  if (!files) return undefined;
  return resolvePinnedPaths(container.project, container.filesPort, files, limit).catch(toCliError);
}

export async function resolveCliPackFiles(root: string, files: readonly string[]): Promise<readonly string[]> {
  return resolveExistingFiles(root, files).catch(toCliError);
}

function toCliError(err: unknown): never {
  if (!(err instanceof PinnedPathError)) throw err;
  if (err.reason === 'invalid') throw invalidArgument(err.message);
  throw new CliError({
    message: err.message,
    errorCode: 'TARGET_NOT_FOUND',
    exitCode: CLI_EXIT_CODES.ENTITY_NOT_FOUND,
    suggestedAction: 'Verify the file path provided in --file.',
  });
}
