import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runImpactCommand } from '../../cli/commands/analysisCommands';
import { handleImpact } from '../tools/analysisTools';
import type { McpContextContainer } from '../composition';

let root = '';
let outputs = '';
beforeAll(() => {
  outputs = mkdtempSync(join(tmpdir(), 'codeprep-method-out-'));
  root = mkdtempSync(join(tmpdir(), 'codeprep-method-'));
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src', 'Service.ts'), 'export class Service {\n  run() {}\n}\n');
  writeFileSync(join(root, 'src', 'use.ts'), "import { Service } from './Service';\nnew Service().run();\n");
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await rm(outputs, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const factory = () => createRepositoryContextContainer(root);

type Result = { target: unknown; impactCandidates: { path: string }[]; warnings: string[] };

describe('CLI / MCP method impact', () => {
  it('returns the same target, candidates and warnings', async () => {
    const output = join(outputs, 'impact.json');
    await runImpactCommand({ argv: ['symbol', 'Service.run'], workspace: root, output, quiet: true }, factory);
    const cli = JSON.parse(readFileSync(output, 'utf8')) as Result;
    const mcp = (await handleImpact(factory() as unknown as McpContextContainer, { target: 'Service.run', targetType: 'symbol' })) as Result;

    expect(cli.impactCandidates.map((c) => c.path)).toEqual(['src/use.ts']);
    expect(cli.warnings.join('\n')).toContain('ANALYSIS_SCOPE_LIMITED');
    expect(mcp).toMatchObject({ target: cli.target, impactCandidates: cli.impactCandidates, warnings: cli.warnings });
  });
});
