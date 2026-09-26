// apps/mcp/types.ts
import type { CandidateEvidenceKind } from '../../src/features/repository-context/domain/CandidateEvidence';
import type { EntryPointCandidateReason } from '../../src/features/repository-context/domain/EntryPointCandidate';
import type { ContextManifest } from '../../src/features/repository-context/domain/ContextManifest';
import type { ContextConfidence, AdaptivePackMode } from '../../src/features/repository-context/domain/ContextConfidence';
import type { ContextPackV2 } from '../../src/features/repository-context/domain/workingset';

import type {
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
  CanonicalContextPackDto,
  CanonicalIndexState,
} from '../../src/features/repository-context/application/contract/CanonicalResultModel';

export type McpIndexState = CanonicalIndexState;

export type McpWorkspaceStatusResult = Readonly<{
  workspaceRoot: string;
  workspaceBound: boolean;
  repositoryIndex: McpIndexState;
  knowledgeIndex: McpIndexState;
  semanticIndex: McpIndexState;
  diagnostics: readonly string[];
}>;

export type McpCandidateEvidenceDto = CanonicalEvidenceDto;
export type McpDiscoveredCandidateDto = CanonicalCandidateDto;
export type McpBuildContextPackResult = CanonicalContextPackDto;



export type McpDiscoverEntryPointsResult = Readonly<{
  task: string;
  candidates: readonly McpDiscoveredCandidateDto[];
  confidence: ContextConfidence;
  suggestedPackStrategy: AdaptivePackMode;
  warnings: readonly string[];
}>;


export type McpPrepareContextResult = Readonly<{
  task: string;
  candidates: readonly McpDiscoveredCandidateDto[];
  confidence: ContextConfidence;
  decision: 'AUTO_FAST_PACK' | 'MANUAL_SELECTION_REQUIRED';
  requiresSelection: boolean;
  strategy: AdaptivePackMode;
  autoSelectedEntryPoints: readonly string[];
  contextPack?: McpBuildContextPackResult;
  warnings: readonly string[];
}>;

import type { ContextProjection } from '../../src/features/repository-context/domain/projection/ContextProjection';

export type McpPrepareContextResponse = McpPrepareContextResult | ContextPackV2 | ContextProjection;

