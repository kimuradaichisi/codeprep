// apps/mcp/tools/buildContextPackTool.ts
import type { McpContextContainer } from '../composition';
import type { McpBuildContextPackResult } from '../types';
import type { DesktopContextFile } from '../../../src/features/repository-context/application/ports';
import { validateSafeRelativePaths } from '../security';
import { stderrLog, stderrError } from '../logger';
import { withValidInput } from '../validation/toolInput';
import { NON_BLANK } from '../validation/inputSchema';
import type { AdaptiveStrategyOverride, AdaptivePackMode } from '../../../src/features/repository-context/domain/discovery/ContextConfidence';
import { evaluateContextConfidence } from '../../../src/features/repository-context/domain/discovery/ContextConfidenceEvaluator';
import { isSearchUnavailable } from '../../../src/features/repository-context/application/contract/searchWarnings';
import { resolveAdaptivePackMode } from '../../../src/features/repository-context/application/context-pack/AdaptiveContextStrategy';

export const BUILD_CONTEXT_PACK_TOOL_NAME = 'codeprep_build_context_pack';

export const buildContextPackToolDefinition = {
  name: BUILD_CONTEXT_PACK_TOOL_NAME,
  description: 'Build a bounded task context pack for selected entry points, returning both structured manifest and packaged file contents.',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', pattern: NON_BLANK, description: 'Task or instruction for context pack.' },
      selectedEntryPoints: {
        type: 'array',
        items: { type: 'string', pattern: NON_BLANK },
        minItems: 1,
        description: 'List of relative paths to entry points chosen by caller/human.',
      },
      tokenLimit: { type: 'integer', minimum: 1000, description: 'Budget limit in estimated tokens (default: 40000).' },
      strategy: {
        type: 'string',
        enum: ['auto', 'fast', 'standard', 'expanded'],
        description: 'Adaptive context pack strategy (default: auto).',
      },
    },
    required: ['task', 'selectedEntryPoints'],
    additionalProperties: false,
  },
} as const;

export type BuildContextPackInput = {
  task: string;
  selectedEntryPoints: readonly string[];
  tokenLimit?: number;
  strategy?: AdaptiveStrategyOverride;
};

async function resolveInput(root: string, input: BuildContextPackInput): Promise<BuildContextPackInput> {
  return {
    task: input.task.trim(),
    selectedEntryPoints: await validateSafeRelativePaths(root, input.selectedEntryPoints),
    tokenLimit: input.tokenLimit ?? 40000,
    strategy: input.strategy ?? 'auto',
  };
}

async function loadFiles(container: McpContextContainer, relativePaths: readonly string[]): Promise<DesktopContextFile[]> {
  const files: DesktopContextFile[] = [];
  for (const rel of relativePaths) {
    const content = await container.fileContentPort.read(container.project, rel);
    if (content !== undefined) files.push({ relativePath: rel, content });
  }
  return files;
}

async function resolveStrategyMode(container: McpContextContainer, task: string, strategy?: AdaptiveStrategyOverride): Promise<AdaptivePackMode> {
  if (strategy && strategy !== 'auto') return strategy;
  const pid = container.project.id;
  const disc = await container.discoverUseCase.execute({ task, projectIds: [pid], maxCandidates: 10 });
  const enriched = await container.enrichUseCase.execute({ task, projectIds: [pid], candidates: disc.candidates, options: { enrichTopN: 5 } });
  return resolveAdaptivePackMode(evaluateContextConfidence({ candidates: enriched, searchUnavailable: isSearchUnavailable(disc.warnings) }));
}

async function executeBuild(container: McpContextContainer, input: BuildContextPackInput): Promise<McpBuildContextPackResult> {
  const mode = await resolveStrategyMode(container, input.task, input.strategy);
  const result = await container.buildContextUseCase.execute({
    taskContext: { projectId: container.project.id, task: input.task, entryPoints: input.selectedEntryPoints },
    tokenLimit: input.tokenLimit,
    strategy: mode,
  });
  const includedPaths = result.manifest.entries.map((e) => e.relativePath);
  const files = await loadFiles(container, includedPaths);
  const content = container.formatter.format({ format: 'markdown', files });
  return { manifest: result.manifest, content, warnings: result.warnings.map((w) => w.message) };
}

async function runBuildContextPack(container: McpContextContainer, rawInput: BuildContextPackInput): Promise<McpBuildContextPackResult> {
  const input = await resolveInput(container.project.rootPath, rawInput);
  stderrLog('Executing codeprep_build_context_pack with ' + input.selectedEntryPoints.length + ' entry points');
  try {
    const res = await executeBuild(container, input);
    stderrLog('Context pack generated: ' + res.manifest.entries.length + ' entries, within limit: ' + res.manifest.budget.withinLimit);
    return res;
  } catch (error) {
    stderrError('Failed to build context pack', error);
    throw error;
  }
}

export const handleBuildContextPack = withValidInput(buildContextPackToolDefinition, runBuildContextPack);
