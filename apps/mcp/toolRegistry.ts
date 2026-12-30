// apps/mcp/toolRegistry.ts
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { McpContextContainer } from './composition';
import { WORKSPACE_STATUS_TOOL_NAME, workspaceStatusToolDefinition, handleWorkspaceStatus } from './tools/workspaceStatusTool';
import { DISCOVER_ENTRY_POINTS_TOOL_NAME, discoverEntryPointsToolDefinition, handleDiscoverEntryPoints } from './tools/discoverEntryPointsTool';
import { BUILD_CONTEXT_PACK_TOOL_NAME, buildContextPackToolDefinition, handleBuildContextPack } from './tools/buildContextPackTool';
import { PREPARE_CONTEXT_TOOL_NAME, prepareContextToolDefinition, handlePrepareContext } from './tools/prepareContextTool';
import {
  INSPECT_TOOL_NAME,
  inspectToolDefinition,
  handleInspect,
  RELATED_TOOL_NAME,
  relatedToolDefinition,
  handleRelated,
  IMPACT_TOOL_NAME,
  impactToolDefinition,
  handleImpact,
} from './tools/analysisTools';
import { stderrError } from './logger';
import { TargetResolutionError } from '../../src/features/repository-context/application/analysis';

export const ALL_TOOLS = [
  workspaceStatusToolDefinition,
  discoverEntryPointsToolDefinition,
  buildContextPackToolDefinition,
  prepareContextToolDefinition,
  inspectToolDefinition,
  relatedToolDefinition,
  impactToolDefinition,
] as const;

export function registerTools(server: Server, container: McpContextContainer): void {
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: ALL_TOOLS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
      const result = await dispatchTool(name, args, container);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (error) {
      stderrError('Tool execution error in ' + name, error);
      return { content: [{ type: 'text', text: 'Error: ' + describeError(error) }], isError: true };
    }
  });
}

/** MCP errors are plain text, so the code is prefixed where clients must tell it apart. */
export function describeError(error: unknown): string {
  if (error instanceof TargetResolutionError && error.code === 'SEARCH_UNAVAILABLE') {
    return `${error.code}: ${error.message} ${error.suggestedAction ?? ''}`.trim();
  }
  if (error instanceof TargetResolutionError && error.code === 'AMBIGUOUS_SYMBOL') return describeAmbiguity(error);
  return error instanceof Error ? error.message : String(error);
}

function describeAmbiguity(error: TargetResolutionError): string {
  const paths = (error.candidates ?? []).map((c) => c.path).join(', ');
  return `${error.message} Candidates: ${paths}. Select one with the "file" argument.`;
}

async function dispatchTool(name: string, args: unknown, container: McpContextContainer): Promise<unknown> {
  if (name === WORKSPACE_STATUS_TOOL_NAME) return handleWorkspaceStatus(container, args);
  if (name === DISCOVER_ENTRY_POINTS_TOOL_NAME) return handleDiscoverEntryPoints(container, args);
  if (name === BUILD_CONTEXT_PACK_TOOL_NAME) return handleBuildContextPack(container, args);
  if (name === PREPARE_CONTEXT_TOOL_NAME) return handlePrepareContext(container, args);
  if (name === INSPECT_TOOL_NAME) return handleInspect(container, args);
  if (name === RELATED_TOOL_NAME) return handleRelated(container, args);
  if (name === IMPACT_TOOL_NAME) return handleImpact(container, args);
  throw new Error('Unknown tool: ' + name);
}

