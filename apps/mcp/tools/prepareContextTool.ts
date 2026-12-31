// apps/mcp/tools/prepareContextTool.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { McpContextContainer } from '../composition';
import type { McpPrepareContextResponse, McpPrepareContextResult } from '../types';
import { toPreparedCandidates } from '../../../src/features/repository-context/application/contract/preparedCandidates';
import { stderrLog, stderrError } from '../logger';
import { resolvePinnedPaths } from '../pinnedPaths';
import { McpRequestParser, prepareInputRules, type McpPrepareInput, type ParsedMcpPrepareInput } from './mcpRequestParser';
import { withValidInput } from '../validation/toolInput';
import { NON_BLANK } from '../validation/inputSchema';
import { TASK_KEYWORD_GUIDANCE } from '../../../src/features/repository-context/application/contract/taskGuidance';
import { withRequestCache } from '../../../src/shared/infrastructure/requestCache';

export const PREPARE_CONTEXT_TOOL_NAME = 'codeprep_prepare_context';

export const prepareContextToolDefinition = {
  name: PREPARE_CONTEXT_TOOL_NAME,
  description: 'Single-entry repository context preparation: discovers entry points and builds a task-specific Context Pack when confidence is HIGH.',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', pattern: NON_BLANK, description: `Task or bug description to prepare context for. Give either task or goal. ${TASK_KEYWORD_GUIDANCE}` },
      goal: { type: 'string', pattern: NON_BLANK, description: 'Goal of the context preparation. Give either task or goal.' },
      anchors: {
        type: 'array',
        items: {
          type: 'object',
          properties: { kind: { type: 'string', enum: ['file'] }, path: { type: 'string', pattern: NON_BLANK } },
          required: ['kind', 'path'],
          additionalProperties: false,
        },
        description: 'Files to pin as candidates (same as explicitPaths).',
      },
      budget: {
        type: 'object',
        properties: {
          maxFiles: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum candidate files; maxCandidates takes precedence (default: 10).' },
          maxTokens: { type: 'integer', minimum: 500, description: 'Token budget for context pack; tokenLimit takes precedence (default: 40000).' },
        },
        additionalProperties: false,
      },
      explicitPaths: {
        type: 'array',
        items: { type: 'string', pattern: NON_BLANK },
        description: 'Explicit file paths known to be relevant to the task.',
      },
      maxCandidates: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum candidate entry points (default: 10, max: 50).' },
      enrichTopN: { type: 'integer', minimum: 1, description: 'Top candidates to enrich (default: 5).' },
      tokenLimit: { type: 'integer', minimum: 1000, description: 'Limit on the estimated tokens of the context pack content (default: 40000). Files other than the entry points are left out to fit it and listed in manifest.omittedEntries.' },
    },
    additionalProperties: false,
  },
} as const;

export type PrepareContextInput = ParsedMcpPrepareInput;

async function runPrepareContext(
  container: McpContextContainer,
  rawInput: McpPrepareInput
): Promise<McpPrepareContextResponse> {
  const input = McpRequestParser.parse(rawInput);
  stderrLog(`Executing codeprep_prepare_context: ${input.task}`);

  return executePrepareContext(container, input);
}

export const handlePrepareContext = withValidInput(prepareContextToolDefinition, runPrepareContext, prepareInputRules);

async function executePrepareContext(
  container: McpContextContainer,
  input: ParsedMcpPrepareInput
): Promise<McpPrepareContextResult> {
  try {
    const { pinnedPaths, ...query } = input;
    const manualPinnedPaths = pinnedPaths
      ? await resolvePinnedPaths(container.project, container.filesPort, pinnedPaths, query.maxCandidates)
      : undefined;
    const res = await withRequestCache(() => container.prepareContextUseCase.execute({ ...query, manualPinnedPaths }));
    return buildPrepareResponse(res, container.project.rootPath);
  } catch (error) {
    stderrError('Failed to prepare context', error);
    throw error;
  }
}

function buildPrepareResponse(
  res: Awaited<ReturnType<McpContextContainer['prepareContextUseCase']['execute']>>,
  ws?: string
): McpPrepareContextResult {
  const prepared = toPreparedCandidates(res.candidates, ws);
  const p = res.contextPack;
  const pack = p ? { manifest: p.manifest, content: p.content, warnings: p.warnings } : undefined;
  stderrLog(`Prepared context: confidence=${res.confidence.level}, decision=${res.decision.decision}, packReady=${Boolean(pack)}`);
  return {
    task: res.task,
    candidates: prepared.candidates,
    confidence: res.confidence,
    decision: res.decision.decision,
    requiresSelection: res.decision.requiresSelection,
    strategy: res.decision.strategy,
    autoSelectedEntryPoints: res.decision.autoSelectedEntryPoints,
    contextPack: pack,
    warnings: [...res.warnings, ...prepared.warnings, ...(p?.warnings ?? [])],
  };
}
