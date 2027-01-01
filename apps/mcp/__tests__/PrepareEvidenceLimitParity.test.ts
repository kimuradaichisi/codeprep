import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runContextCommand } from '../../cli/commands/contextCommand';
import { handleDiscoverEntryPoints } from '../tools/discoverEntryPointsTool';
import { handlePrepareContext } from '../tools/prepareContextTool';
import type { McpContextContainer } from '../composition';

type Output = { candidates: { path: string; evidence: unknown[] }[]; warnings: string[] };

const TASK = 'Fix widgetAssembler';
const TARGET = 'src/widgetAssembler.ts';

let root = '';
let outputs = '';
beforeAll(() => {
  outputs = mkdtempSync(join(tmpdir(), 'codeprep-evidence-out-'));
  root = mkdtempSync(join(tmpdir(), 'codeprep-evidence-'));
  mkdirSync(join(root, 'src', 'parts'), { recursive: true });
  const imports = Array.from({ length: 8 }, (_, i) => `import { part${i} } from './parts/part${i}';`);
  writeFileSync(join(root, TARGET), `${imports.join('\n')}\nexport const widgetAssembler = 1;\n`);
  for (let i = 0; i < 8; i++) writeFileSync(join(root, 'src', 'parts', `part${i}.ts`), `export const part${i} = ${i};\n`);
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await rm(outputs, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const factory = () => createRepositoryContextContainer(root);
const mcpContainer = () => factory() as unknown as McpContextContainer;
const evidenceOfTarget = (output: Output) => output.candidates.find((c) => c.path === TARGET)?.evidence ?? [];

describe('context prepare evidence limit', () => {
  it('is the same for CLI and MCP', async () => {
    const output = join(outputs, 'prepare.json');
    await runContextCommand({ workspace: root, task: TASK, format: 'json', pack: false, output, quiet: true }, factory);
    const cli = JSON.parse(readFileSync(output, 'utf8')) as { warnings: string[]; result: Output };
    const mcp = (await handlePrepareContext(mcpContainer(), { task: TASK })) as unknown as Output;

    expect(evidenceOfTarget(cli.result)).toHaveLength(5);
    expect(mcp.candidates).toEqual(cli.result.candidates);
    expect(cli.warnings.filter((w) => w.startsWith('RESULTS_TRUNCATED:'))).toHaveLength(1);
    expect(mcp.warnings).toEqual(cli.warnings);
  });

  it('does not apply to discover', async () => {
    const discovered = (await handleDiscoverEntryPoints(mcpContainer(), { task: TASK })) as unknown as Output;

    expect(evidenceOfTarget(discovered).length).toBeGreaterThan(5);
    expect(discovered.warnings.filter((w) => w.startsWith('RESULTS_TRUNCATED:'))).toEqual([]);
  });
});
