// apps/mcp/index.ts
import { runServer } from './server';
import { stderrError } from './logger';
import { parseServerArgs, ServerArgumentError } from './serverArgs';

/** Same exit code as the CLI's INVALID_ARGUMENTS. */
const INVALID_ARGUMENTS_EXIT_CODE = 2;

async function main(): Promise<void> {
  const { workspace } = parseServerArgs(process.argv.slice(2));
  await runServer(workspace ?? process.cwd());
}

main().catch((err) => {
  stderrError('Fatal error in MCP CLI', err);
  process.exit(err instanceof ServerArgumentError ? INVALID_ARGUMENTS_EXIT_CODE : 1);
});
