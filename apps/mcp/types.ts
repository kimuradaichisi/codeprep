// apps/mcp/types.ts
import type { ContextConfidence, AdaptivePackMode } from '../../src/features/repository-context/domain/discovery/ContextConfidence';

import type {
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
  CanonicalContextPackDto,
  CanonicalIndexState,
} from '../../src/features/repository-context/application/contract/CanonicalResultModel';

import type { TextSearchState } from '../../src/features/repository-context/application/ports';

export type McpIndexState = CanonicalIndexState;

export type McpWorkspaceStatusResult = Readonly<{
  workspaceRoot: string;
  workspaceBound: boolean;
  repositoryIndex: McpIndexState;
  knowledgeIndex: McpIndexState;
  semanticIndex: McpIndexState;
  textSearch: TextSearchState;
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

export type McpPrepareContextResponse = McpPrepareContextResult;

