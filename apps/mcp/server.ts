// apps/mcp/server.ts
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMcpContainer } from './composition';
import { registerTools } from './toolRegistry';
import { stderrLog, stderrError } from './logger';
import { sanitizeWorkspacePath } from './security';
import { findWorkspaceProblem } from '../../src/features/repository-context/infrastructure/security/workspaceAvailability';
import { CODEPREP_VERSION } from '../../src/shared/version';

export const SERVER_NAME = 'codeprep-context-server';

async function startTransport(server: Server, root: string): Promise<void> {
  stderrLog('Starting MCP stdio server for workspace: ' + root);
  await server.connect(new StdioServerTransport());
  stderrLog('MCP Server connected via stdio transport');
}

export function createServer(workspaceRoot: string): { server: Server; connect: () => Promise<void> } {
  const container = createMcpContainer(workspaceRoot);
  const server = new Server({ name: SERVER_NAME, version: CODEPREP_VERSION }, { capabilities: { tools: {} } });
  registerTools(server, container);
  return { server, connect: () => startTransport(server, workspaceRoot) };
}

/** Same exit code as the CLI's REPOSITORY_UNAVAILABLE. */
const REPOSITORY_UNAVAILABLE_EXIT_CODE = 5;

export async function runServer(workspaceRoot: string): Promise<void> {
  const problem = findWorkspaceProblem(sanitizeWorkspacePath(workspaceRoot));
  if (problem) {
    stderrError('Fatal error starting MCP server', new Error(problem));
    process.exit(REPOSITORY_UNAVAILABLE_EXIT_CODE);
  }
  try {
    const { connect } = createServer(workspaceRoot);
    await connect();
  } catch (error) {
    stderrError('Fatal error starting MCP server', error);
    process.exit(1);
  }
}
