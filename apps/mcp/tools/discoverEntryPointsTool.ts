// apps/mcp/tools/discoverEntryPointsTool.ts
import type { McpContextContainer } from '../composition';
import type { McpDiscoverEntryPointsResult } from '../types';
import { transformCandidates } from './candidateTransformer';
import { stderrLog, stderrError } from '../logger';
import { withValidInput } from '../validation/toolInput';
import { NON_BLANK } from '../validation/inputSchema';
import { TASK_KEYWORD_GUIDANCE } from '../../../src/features/repository-context/application/contract/taskGuidance';
import { discoverJudgedCandidates } from '../../../src/features/repository-context/application/discovery/discoverJudgedCandidates';
import { toPublicWarnings } from '../../../src/features/repository-context/application/contract/searchWarnings';
import { resolveAdaptivePackMode } from '../../../src/features/repository-context/application/context-pack/AdaptiveContextStrategy';
import { withRequestCache } from '../../../src/shared/infrastructure/requestCache';

export const DISCOVER_ENTRY_POINTS_TOOL_NAME = 'codeprep_discover_entry_points';

export const discoverEntryPointsToolDefinition = {
  name: DISCOVER_ENTRY_POINTS_TOOL_NAME,
  description: 'Discover entry point candidates in the workspace based on the task description, enriched with native structural evidence.',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', pattern: NON_BLANK, description: `Task or bug description to search entry points for. ${TASK_KEYWORD_GUIDANCE}` },
      maxCandidates: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum number of candidates to return (default: 10, max: 50).' },
      enrichTopN: { type: 'integer', minimum: 1, maximum: 20, description: 'Number of top candidates to enrich with structural evidence (default: 5, max: 20).' },
    },
    required: ['task'],
    additionalProperties: false,
  },
} as const;

export type DiscoverEntryPointsInput = { task: string; maxCandidates?: number; enrichTopN?: number };

function applyDefaults(input: DiscoverEntryPointsInput): Required<DiscoverEntryPointsInput> {
  return { task: input.task.trim(), maxCandidates: input.maxCandidates ?? 10, enrichTopN: input.enrichTopN ?? 5 };
}

async function executeDiscovery(container: McpContextContainer, input: Required<DiscoverEntryPointsInput>): Promise<McpDiscoverEntryPointsResult> {
  const ports = { projectId: container.project.id, discoverUseCase: container.discoverUseCase, enrichUseCase: container.enrichUseCase };
  const { confidence, candidates, searchWarnings } = await withRequestCache(() => discoverJudgedCandidates(ports, input));
  return {
    task: input.task,
    candidates: transformCandidates(candidates),
    confidence,
    suggestedPackStrategy: resolveAdaptivePackMode(confidence),
    warnings: toPublicWarnings(searchWarnings),
  };
}

async function runDiscoverEntryPoints(container: McpContextContainer, rawInput: DiscoverEntryPointsInput): Promise<McpDiscoverEntryPointsResult> {
  const input = applyDefaults(rawInput);
  stderrLog('Executing codeprep_discover_entry_points: ' + input.task.slice(0, 50));
  try {
    const res = await executeDiscovery(container, input);
    stderrLog('Discovered ' + res.candidates.length + ' entry point candidates');
    return res;
  } catch (error) {
    stderrError('Failed to discover entry points', error);
    throw error;
  }
}

export const handleDiscoverEntryPoints = withValidInput(discoverEntryPointsToolDefinition, runDiscoverEntryPoints);
