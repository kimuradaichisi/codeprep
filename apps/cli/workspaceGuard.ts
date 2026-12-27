/*
 * Copyright 2026 CodePrep Contributors
 */
import { CliError, CLI_EXIT_CODES } from './errors/cliError';
import { findWorkspaceProblem } from '../../src/features/repository-context/infrastructure/security/workspaceAvailability';

export function assertWorkspaceAvailable(workspaceRoot: string): void {
  const problem = findWorkspaceProblem(workspaceRoot);
  if (!problem) return;
  throw new CliError({
    message: problem,
    exitCode: CLI_EXIT_CODES.REPOSITORY_UNAVAILABLE,
    errorCode: 'REPOSITORY_UNAVAILABLE',
    suggestedAction: 'Pass an existing, readable directory with --workspace.',
  });
}
