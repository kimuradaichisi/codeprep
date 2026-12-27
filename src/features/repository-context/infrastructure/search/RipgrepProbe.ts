/*
 * Copyright 2026 CodePrep Contributors
 */
import { existsSync } from 'fs';
import type { TextSearchProbePort, TextSearchStatus } from '../../application/ports';
import { isMissingRgError, nodeProcessRunner, type ProcessRunner } from './RipgrepClient';

/** Reports whether `rg --version` can be executed. */
export class RipgrepProbe implements TextSearchProbePort {
  public constructor(
    private readonly runner: ProcessRunner = nodeProcessRunner,
    private readonly workspaceRoot: string = process.cwd(),
  ) {}

  public async probe(): Promise<TextSearchStatus> {
    try {
      const output = await this.runner.run('rg', ['--version'], this.workingDirectory());
      return output.exitCode === 0 ? { state: 'ready' } : failed(`exit code ${output.exitCode}`);
    } catch (error) {
      return isMissingRgError(error) ? missing() : failed(String(error));
    }
  }

  // The search runs in the workspace, so the probe resolves `rg` from there too.
  private workingDirectory(): string {
    return existsSync(this.workspaceRoot) ? this.workspaceRoot : process.cwd();
  }
}

const missing = (): TextSearchStatus => ({
  state: 'missing',
  diagnostic: 'Text search unavailable: ripgrep (`rg`) was not found on PATH. Install ripgrep and retry.',
});

const failed = (reason: string): TextSearchStatus => ({
  state: 'error',
  diagnostic: `Text search check failed: \`rg --version\` could not be completed (${reason}).`,
});
