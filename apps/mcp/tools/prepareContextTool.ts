// apps/mcp/tools/prepareContextTool.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { McpContextContainer } from '../composition';
import type { McpPrepareContextResponse, McpPrepareContextResult } from '../types';
import { transformCandidates } from './candidateTransformer';
import { stderrLog, stderrError } from '../logger';
import { McpRequestParser, type ParsedMcpPrepareInput } from './mcpRequestParser';

export const PREPARE_CONTEXT_TOOL_NAME = 'codeprep_prepare_context';

export const prepareContextToolDefinition = {
  name: PREPARE_CONTEXT_TOOL_NAME,
  description: 'Single-entry repository context preparation: discovers entry points and builds a task-specific Context Pack when confidence is HIGH.',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', description: 'Task or bug description to prepare context for.' },
      goal: { type: 'string', description: 'Goal of the context preparation.' },
      intent: {
        type: 'string',
        enum: ['change', 'review', 'understand', 'impact', 'investigate', 'document', 'test'],
        description: 'Context intent (default: "change").',
      },
      anchors: {
        type: 'array',
        items: { type: 'object' },
        description: 'Context anchors (file, symbol, text, directory).',
      },
      scope: {
        type: 'object',
        description: 'Context scope restriction (auto, file, directory, feature, repository).',
      },
      strategy: {
        type: 'string',
        enum: ['fast', 'standard'],
        description: 'Preparation strategy ("fast" or "standard").',
      },
      budget: {
        type: 'object',
        properties: {
          maxFiles: { type: 'number', description: 'Maximum files in context (default: 10).' },
          maxTokens: { type: 'number', description: 'Token budget for context pack (default: 40000).' },
        },
        additionalProperties: false,
      },
      explicitPaths: {
        type: 'array',
        items: { type: 'string' },
        description: 'Explicit file paths known to be relevant to the task.',
      },
      maxCandidates: { type: 'number', description: 'Maximum candidate entry points (default: 10).' },
      enrichTopN: { type: 'number', description: 'Top candidates to enrich (default: 5).' },
      tokenLimit: { type: 'number', description: 'Token limit (default: 40000).' },
    },
    additionalProperties: false,
  },
} as const;

export type PrepareContextInput = ParsedMcpPrepareInput;

export async function handlePrepareContext(
  container: McpContextContainer,
  rawInput: unknown
): Promise<McpPrepareContextResponse> {
  const input = McpRequestParser.parse(rawInput);
  stderrLog(`Executing codeprep_prepare_context: ${input.task} (strategy=${input.strategy ?? 'auto'})`);

  return executePrepareContext(container, input);
}

async function executePrepareContext(
  container: McpContextContainer,
  input: ParsedMcpPrepareInput
): Promise<McpPrepareContextResult> {
  try {
    const res = await container.prepareContextUseCase.execute(input);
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
  const dtos = transformCandidates(res.candidates, ws);
  const p = res.contextPack;
  const pack = p ? { manifest: p.manifest, content: p.content, warnings: p.warnings } : undefined;
  stderrLog(`Prepared context: confidence=${res.confidence.level}, decision=${res.decision.decision}, packReady=${Boolean(pack)}`);
  return {
    task: res.task,
    candidates: dtos,
    confidence: res.confidence,
    decision: res.decision.decision,
    requiresSelection: res.decision.requiresSelection,
    strategy: res.decision.strategy,
    autoSelectedEntryPoints: res.decision.autoSelectedEntryPoints,
    contextPack: pack,
    warnings: [...res.warnings, ...(p?.warnings ?? [])],
  };
}
