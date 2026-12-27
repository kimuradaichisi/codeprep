/*
 * Copyright 2026 CodePrep Contributors
 */
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import type { McpContextContainer } from '../composition';
import type { AnalysisTargetType, RelationDirection } from '../../../src/features/repository-context/application/analysis';

export const INSPECT_TOOL_NAME = 'codeprep_inspect';
export const RELATED_TOOL_NAME = 'codeprep_related';
export const IMPACT_TOOL_NAME = 'codeprep_impact';

export const inspectToolDefinition: Tool = {
  name: INSPECT_TOOL_NAME,
  description: 'Inspect a file or symbol definition, direct relations, and evidence.',
  inputSchema: {
    type: 'object',
    properties: {
      targetType: { type: 'string', enum: ['file', 'symbol'], description: 'Target entity type.', default: 'file' },
      target: { type: 'string', description: 'Target file path or symbol name.' },
      file: { type: 'string', description: 'Optional declaring file path for symbol target (qualified target).' },
      limit: { type: 'number', description: 'Max relations to include.' },
    },
    required: ['target'],
  },
};

export const relatedToolDefinition: Tool = {
  name: RELATED_TOOL_NAME,
  description: 'Find files or symbols related to the target with direction and evidence.',
  inputSchema: {
    type: 'object',
    properties: {
      targetType: { type: 'string', enum: ['file', 'symbol'], description: 'Target entity type.', default: 'file' },
      target: { type: 'string', description: 'Target file path or symbol name.' },
      file: { type: 'string', description: 'Optional declaring file path for symbol target (qualified target).' },
      direction: { type: 'string', enum: ['both', 'outgoing', 'incoming'], description: 'Traversal direction.', default: 'both' },
      limit: { type: 'number', description: 'Max candidates to return.', default: 20 },
    },
    required: ['target'],
  },
};

export const impactToolDefinition: Tool = {
  name: IMPACT_TOOL_NAME,
  description: 'Analyze evidence-backed impact candidates if target file or symbol is changed.',
  inputSchema: {
    type: 'object',
    properties: {
      targetType: { type: 'string', enum: ['file', 'symbol'], description: 'Target entity type.', default: 'file' },
      target: { type: 'string', description: 'Target file path or symbol name.' },
      file: { type: 'string', description: 'Optional declaring file path for symbol target (qualified target).' },
      limit: { type: 'number', description: 'Max impact candidates to return.', default: 25 },
    },
    required: ['target'],
  },
};

interface InspectToolArgs {
  readonly targetType?: AnalysisTargetType;
  readonly target: string;
  readonly file?: string;
  readonly limit?: number;
}

export async function handleInspect(container: McpContextContainer, rawArgs: unknown): Promise<unknown> {
  if (!container.inspectUseCase) throw new Error('inspectUseCase is not configured in container');
  const args = rawArgs as InspectToolArgs;
  return container.inspectUseCase.execute({
    targetType: args.targetType ?? 'file',
    target: args.target,
    file: args.file,
    limit: args.limit,
  });
}

interface RelatedToolArgs {
  readonly targetType?: AnalysisTargetType;
  readonly target: string;
  readonly file?: string;
  readonly direction?: RelationDirection;
  /** Retired: accepted by the type only so that it can be rejected. */
  readonly depth?: unknown;
  readonly limit?: number;
}

export async function handleRelated(container: McpContextContainer, rawArgs: unknown): Promise<unknown> {
  if (!container.relatedUseCase) throw new Error('relatedUseCase is not configured in container');
  const args = rawArgs as RelatedToolArgs;
  if (args.depth !== undefined) {
    throw new Error('Input "depth" was retired and is no longer accepted. The traversal depth is not selectable.');
  }
  return container.relatedUseCase.execute({
    targetType: args.targetType ?? 'file',
    target: args.target,
    file: args.file,
    direction: args.direction,
    limit: args.limit,
  });
}

interface ImpactToolArgs {
  readonly targetType?: AnalysisTargetType;
  readonly target: string;
  readonly file?: string;
  readonly limit?: number;
}

export async function handleImpact(container: McpContextContainer, rawArgs: unknown): Promise<unknown> {
  if (!container.impactUseCase) throw new Error('impactUseCase is not configured in container');
  const args = rawArgs as ImpactToolArgs;
  return container.impactUseCase.execute({
    targetType: args.targetType ?? 'file',
    target: args.target,
    file: args.file,
    limit: args.limit,
  });
}
