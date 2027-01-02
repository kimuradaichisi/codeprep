/*
 * Copyright 2026 CodePrep Contributors
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runImpactCommand, runInspectCommand, runRelatedCommand } from '../../cli/commands/analysisCommands';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';
import type { McpContextContainer } from '../composition';

let root = '';
let outputs = '';
beforeAll(() => {
  outputs = mkdtempSync(join(tmpdir(), 'codeprep-tracked-out-'));
  root = mkdtempSync(join(tmpdir(), 'codeprep-tracked-'));
  mkdirSync(join(root, 'build'));
  writeFileSync(join(root, 'build', 'plugin.ts'), 'export const appendExport = 1;\n');
  writeFileSync(join(root, 'use.ts'), "import { appendExport } from './build/plugin';\nappendExport;\n");
  execFileSync('git', ['init', '-q'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await rm(outputs, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const factory = () => createRepositoryContextContainer(root);
const container = () => factory() as unknown as McpContextContainer;
const commands = {
  impact: [runImpactCommand, handleImpact],
  inspect: [runInspectCommand, handleInspect],
  related: [runRelatedCommand, handleRelated],
} as const;
const targets = [
  ['file', 'build/plugin.ts', undefined],
  ['symbol', 'appendExport', 'build/plugin.ts'],
  ['symbol', 'appendExport', undefined],
] as const;

describe('CLI / MCP on a file of a tracked build folder', { timeout: 30000 }, () => {
  it.each(['impact', 'inspect', 'related'] as const)('%s reads it, and both agree', async (name) => {
    const [runCommand, handle] = commands[name];
    for (const [targetType, target, file] of targets) {
      const output = join(outputs, `${name}.json`);
      const argv = [targetType, target, ...(file ? ['--file', file] : [])];
      await runCommand({ argv, workspace: root, output, quiet: true }, factory);
      const cli = JSON.parse(readFileSync(output, 'utf8')) as object;
      const mcp = await handle(container(), { targetType, target, file });

      expect(JSON.stringify(cli)).toContain('use.ts');
      expect(mcp).toMatchObject(cli);
    }
  });
});
