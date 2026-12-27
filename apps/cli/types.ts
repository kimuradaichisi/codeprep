/*
 * Copyright 2026 CodePrep Contributors
 */
import type { ContextConfidence } from '../../src/features/repository-context/domain/discovery/ContextConfidence';

import type {
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
  CanonicalContextPackDto,
} from '../../src/features/repository-context/application/contract/CanonicalResultModel';

export type CliEvidenceDto = CanonicalEvidenceDto;
export type CliCandidateDto = CanonicalCandidateDto;
export type CliContextPackDto = CanonicalContextPackDto;

export interface CliContextResult {
  readonly schemaVersion: '1';
  readonly task: string;
  readonly workspace: string;
  readonly result: {
    readonly decision: string;
    readonly confidence: ContextConfidence;
    readonly requiresSelection: boolean;
    readonly strategy: string;
    readonly candidates: readonly CliCandidateDto[];
    readonly contextPack: CliContextPackDto | null;
  };
  readonly warnings: readonly string[];
}

export type CliResult = CliContextResult;

