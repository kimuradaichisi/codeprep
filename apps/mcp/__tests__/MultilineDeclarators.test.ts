/*
 * Copyright 2026 CodePrep Contributors
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { laterDeclarations } from '../../../src/features/repository-context/infrastructure/code/laterDeclarations';
import { runImpactCommand, runInspectCommand, runRelatedCommand } from '../../cli/commands/analysisCommands';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';
import type { McpContextContainer } from '../composition';

let root = '';
let outputs = '';
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-lines-'));
  outputs = mkdtempSync(join(tmpdir(), 'codeprep-lines-out-'));
  writeFileSync(join(root, 'a.ts'), 'export const other = 2,\n  total = 1;\n');
  writeFileSync(join(root, 'use.ts'), "import { total } from './a';\ntotal;\n");
});
afterAll(async () => {
  for (const dir of [root, outputs]) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const factory = () => createRepositoryContextContainer(root);
const commands = {
  impact: [runImpactCommand, handleImpact],
  inspect: [runInspectCommand, handleInspect],
  related: [runRelatedCommand, handleRelated],
} as const;

describe('CLI / MCP on a later variable of a statement over several lines (#102)', { timeout: 30000 }, () => {
  it.each(['impact', 'inspect', 'related'] as const)('%s finds the declaration, with and without --file', async (name) => {
    const [runCommand, handle] = commands[name];
    for (const file of ['a.ts', undefined]) {
      const output = join(outputs, `${name}.json`);
      const argv = ['symbol', 'total', ...(file ? ['--file', file] : [])];
      await runCommand({ argv, workspace: root, output, quiet: true }, factory);
      const cli = JSON.parse(readFileSync(output, 'utf8')) as object;
      const mcp = await handle(factory() as unknown as McpContextContainer, { targetType: 'symbol', target: 'total', file });

      expect(JSON.stringify(cli)).toContain('"path":"a.ts"');
      expect(JSON.stringify(cli)).toContain('"startLine":2');
      expect(JSON.stringify(cli)).toContain('use.ts');
      expect(mcp).toMatchObject(cli);
    }
  });

  it.each([
    ['const a = f(x,\n  total);\n'], ['const a = {\n  total: 1,\n};\n'], ['run(a,\n  total = 1);\n'],
    ['const total = 1;\n'], ['for (let a = 0,\n  total = 1; ; ) {}\n'],
  ])('reads no later variable in %j', (content) => {
    expect(laterDeclarations('x.ts', content, 'total')).toEqual([]);
  });

  it('reads one inside a function, which is not exported', () => {
    expect(laterDeclarations('x.ts', 'export function f() {\n  let a,\n    total;\n}\n', 'total'))
      .toEqual([{ line: 3, exported: false }]);
  });
});
