/*
 * Copyright 2026 CodePrep Contributors
 */
import type { McpContextContainer } from '../composition';
import type { AnalysisTargetType, RelationDirection } from '../../../src/features/repository-context/application/analysis';
import { withValidInput, type InputRules } from '../validation/toolInput';
import { NON_BLANK } from '../validation/inputSchema';

export const INSPECT_TOOL_NAME = 'codeprep_inspect';
export const RELATED_TOOL_NAME = 'codeprep_related';
export const IMPACT_TOOL_NAME = 'codeprep_impact';

const targetProperties = {
  targetType: { type: 'string', enum: ['file', 'symbol'], description: 'Target entity type.', default: 'file' },
  target: { type: 'string', pattern: NON_BLANK, description: 'Target file path or symbol name.' },
  file: { type: 'string', pattern: NON_BLANK, description: 'Declaring file path of a symbol target. Accepted only with targetType "symbol".' },
} as const;

export const inspectToolDefinition = {
  name: INSPECT_TOOL_NAME,
  description: 'Inspect a file or symbol definition, direct relations, and evidence.',
  inputSchema: {
    type: 'object',
    properties: { ...targetProperties },
    required: ['target'],
    additionalProperties: false,
  },
} as const;

export const relatedToolDefinition = {
  name: RELATED_TOOL_NAME,
  description: 'Find files or symbols related to the target with direction and evidence.',
  inputSchema: {
    type: 'object',
    properties: {
      ...targetProperties,
      direction: { type: 'string', enum: ['both', 'outgoing', 'incoming'], description: 'Traversal direction.', default: 'both' },
      limit: { type: 'integer', minimum: 1, description: 'Max candidates to return (default: 20).' },
    },
    required: ['target'],
    additionalProperties: false,
  },
} as const;

export const impactToolDefinition = {
  name: IMPACT_TOOL_NAME,
  description: 'Analyze evidence-backed impact candidates if target file or symbol is changed.',
  inputSchema: {
    type: 'object',
    properties: {
      ...targetProperties,
      limit: { type: 'integer', minimum: 1, description: 'Max impact candidates to return (default: 25).' },
    },
    required: ['target'],
    additionalProperties: false,
  },
} as const;

const assertFileQualifiesSymbol: InputRules['combine'] = ({ file, targetType }) => {
  if (file !== undefined && targetType !== 'symbol') {
    throw new Error('Field "file" is accepted only when "targetType" is "symbol". A file is named by "target".');
  }
};

interface TargetToolArgs {
  readonly targetType?: AnalysisTargetType;
  readonly target: string;
  readonly file?: string;
}

interface RelatedToolArgs extends TargetToolArgs {
  readonly direction?: RelationDirection;
  readonly limit?: number;
}

interface ImpactToolArgs extends TargetToolArgs {
  readonly limit?: number;
}

async function runInspect(container: McpContextContainer, args: TargetToolArgs): Promise<unknown> {
  if (!container.inspectUseCase) throw new Error('inspectUseCase is not configured in container');
  return container.inspectUseCase.execute({
    targetType: args.targetType ?? 'file',
    target: args.target,
    file: args.file,
  });
}

async function runRelated(container: McpContextContainer, args: RelatedToolArgs): Promise<unknown> {
  if (!container.relatedUseCase) throw new Error('relatedUseCase is not configured in container');
  return container.relatedUseCase.execute({
    targetType: args.targetType ?? 'file',
    target: args.target,
    file: args.file,
    direction: args.direction,
    limit: args.limit,
  });
}

async function runImpact(container: McpContextContainer, args: ImpactToolArgs): Promise<unknown> {
  if (!container.impactUseCase) throw new Error('impactUseCase is not configured in container');
  return container.impactUseCase.execute({
    targetType: args.targetType ?? 'file',
    target: args.target,
    file: args.file,
    limit: args.limit,
  });
}

export const handleInspect = withValidInput(inspectToolDefinition, runInspect, {
  retired: { limit: 'The number of relations is not selectable; omit limit.' },
  combine: assertFileQualifiesSymbol,
});

export const handleRelated = withValidInput(relatedToolDefinition, runRelated, {
  retired: { depth: 'The traversal depth is not selectable.' },
  combine: assertFileQualifiesSymbol,
});

export const handleImpact = withValidInput(impactToolDefinition, runImpact, { combine: assertFileQualifiesSymbol });
