/*
 * Copyright 2026 CodePrep Contributors
 */

export const CLI_EXIT_CODES = {
  SUCCESS: 0,
  UNEXPECTED_FAILURE: 1,
  INVALID_ARGUMENTS: 2,
  REPOSITORY_UNAVAILABLE: 5,
  ENTITY_NOT_FOUND: 6,
} as const;

export type CliExitCodeValue = (typeof CLI_EXIT_CODES)[keyof typeof CLI_EXIT_CODES];

export type ErrorCandidate = Readonly<{ path: string; line?: number }>;

export interface StructuredErrorPayload {
  readonly schemaVersion: 1;
  readonly ok: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly suggestedAction?: string;
    readonly candidates?: readonly ErrorCandidate[];
  };
}

export class CliError extends Error {
  public readonly exitCode: CliExitCodeValue;
  public readonly errorCode: string;
  public readonly suggestedAction?: string;
  public readonly candidates?: readonly ErrorCandidate[];

  public constructor(params: {
    message: string;
    exitCode: CliExitCodeValue;
    errorCode: string;
    suggestedAction?: string;
    candidates?: readonly ErrorCandidate[];
  }) {
    super(params.message);
    this.name = 'CliError';
    this.exitCode = params.exitCode;
    this.errorCode = params.errorCode;
    this.suggestedAction = params.suggestedAction;
    this.candidates = params.candidates;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function invalidArgument(message: string, suggestedAction = 'codeprep commands --json'): CliError {
  return new CliError({ message, suggestedAction, errorCode: 'INVALID_ARGUMENTS', exitCode: CLI_EXIT_CODES.INVALID_ARGUMENTS });
}

/** One line per candidate for the output that is not JSON. */
export function formatErrorCandidates(candidates: readonly ErrorCandidate[] = []): readonly string[] {
  return candidates.map((c) => `Candidate: ${c.path}${c.line === undefined ? '' : `:${c.line}`}`);
}

export function createStructuredErrorResponse(err: unknown): StructuredErrorPayload {
  if (err instanceof CliError) {
    return {
      schemaVersion: 1,
      ok: false,
      error: {
        code: err.errorCode,
        message: err.message,
        suggestedAction: err.suggestedAction,
        ...(err.candidates?.length ? { candidates: err.candidates } : {}),
      },
    };
  }

  const message = err instanceof Error ? err.message : String(err);
  return {
    schemaVersion: 1,
    ok: false,
    error: {
      code: 'UNEXPECTED_FAILURE',
      message,
      suggestedAction: 'codeprep commands --json',
    },
  };
}

export function resolveExitCode(err: unknown): number {
  if (err instanceof CliError) {
    return err.exitCode;
  }
  return CLI_EXIT_CODES.UNEXPECTED_FAILURE;
}
