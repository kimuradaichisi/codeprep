/*
 * Copyright 2026 CodePrep Contributors
 */
import type { ContextConfidence } from '../../src/features/repository-context/domain/ContextConfidence';
import type { ContextManifest } from '../../src/features/repository-context/domain/ContextManifest';

import type {
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
  CanonicalContextPackDto,
} from '../../src/features/repository-context/application/contract/CanonicalResultModel';

export type CliEvidenceDto = CanonicalEvidenceDto;
export type CliCandidateDto = CanonicalCandidateDto;
export type CliContextPackDto = CanonicalContextPackDto;


import type { ContextPackV2 } from '../../src/features/repository-context/domain/workingset';
import type { ContextProjection } from '../../src/features/repository-context/domain/projection/ContextProjection';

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
}

export type CliResult = CliContextResult | ContextPackV2 | ContextProjection;

