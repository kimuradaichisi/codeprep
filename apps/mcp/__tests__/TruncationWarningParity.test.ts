import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runImpactCommand, runInspectCommand, runRelatedCommand } from '../../cli/commands/analysisCommands';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';
import type { McpContextContainer } from '../composition';

const TARGET = 'src/widget.ts';

let root = '';
let outputs = '';
beforeAll(() => {
  outputs = mkdtempSync(join(tmpdir(), 'codeprep-truncation-out-'));
  root = mkdtempSync(join(tmpdir(), 'codeprep-truncation-'));
  mkdirSync(join(root, 'src', 'use'), { recursive: true });
  writeFileSync(join(root, TARGET), 'export const widget = 1;\n');
  for (let i = 0; i < 35; i++) {
    writeFileSync(join(root, 'src', 'use', `ref${i}.ts`), "import { widget } from '../widget';\n");
  }
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await rm(outputs, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const factory = () => createRepositoryContextContainer(root);
const mcpContainer = () => factory() as unknown as McpContextContainer;

const CASES = [
  ['inspect', runInspectCommand, handleInspect],
  ['related', runRelatedCommand, handleRelated],
  ['impact', runImpactCommand, handleImpact],
] as const;

describe('CLI / MCP truncation warnings', () => {
  it.each(CASES)('%s reports the same warnings', async (name, runCli, runMcp) => {
    const output = join(outputs, `${name}.json`);
    await runCli({ argv: [TARGET], workspace: root, output, quiet: true }, factory);
    const cli = JSON.parse(readFileSync(output, 'utf8')) as { warnings: string[] };
    const mcp = (await runMcp(mcpContainer(), { target: TARGET })) as { warnings: string[] };

    expect(cli.warnings.join('\n')).toContain('35');
    expect(mcp.warnings).toEqual(cli.warnings);
  });
});
