/*
 * Copyright 2026 CodePrep Contributors
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { parseModuleStatements } from '../../../src/features/repository-context/infrastructure/code/TypeScriptModuleStatements';
import { runImpactCommand, runInspectCommand, runRelatedCommand } from '../../cli/commands/analysisCommands';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';
import type { McpContextContainer } from '../composition';

const shapes = {
  oneLine: ["import { order } from './a';\nexport { order };\n", 'order'],
  manyLines: ["import {\n  order,\n} from './a';\nexport {\n  order,\n};\n", 'order'],
  renamed: ["import { order } from './a';\nexport { order as total };\n", 'total'],
  renamedTwice: ["import { order as first } from './a';\nexport { first as total };\n", 'total'],
} as const;

const roots: string[] = [];
const workspace = (index: string, name: string): string => {
  const root = mkdtempSync(join(tmpdir(), 'codeprep-local-'));
  roots.push(root);
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'a.ts'), 'export const order = 1;\n');
  writeFileSync(join(root, 'src', 'index.ts'), index);
  writeFileSync(join(root, 'src', 'use.ts'), `import { ${name} } from './index';\n${name};\n`);
  return root;
};
let outputs = '';
beforeAll(() => { outputs = mkdtempSync(join(tmpdir(), 'codeprep-local-out-')); });
afterAll(async () => {
  for (const dir of [...roots, outputs]) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const commands = {
  impact: [runImpactCommand, handleImpact],
  inspect: [runInspectCommand, handleInspect],
  related: [runRelatedCommand, handleRelated],
} as const;

describe('CLI / MCP through a local export of an imported name (#108)', { timeout: 60000 }, () => {
  it.each(Object.keys(shapes) as (keyof typeof shapes)[])('%s reaches the user', async (shape) => {
    const [index, name] = shapes[shape];
    const root = workspace(index, name);
    const factory = () => createRepositoryContextContainer(root);
    for (const [runCommand, handle] of Object.values(commands)) {
      const output = join(outputs, `${shape}.json`);
      await runCommand({ argv: ['symbol', 'order', '--file', 'src/a.ts'], workspace: root, output, quiet: true }, factory);
      const cli = JSON.parse(readFileSync(output, 'utf8')) as object;
      const request = { targetType: 'symbol' as const, target: 'order', file: 'src/a.ts' };
      const mcp = await handle(factory() as unknown as McpContextContainer, request);

      expect(JSON.stringify(cli)).toContain('src/use.ts');
      expect(JSON.stringify(cli)).toContain('src/index.ts');
      expect(mcp).toMatchObject(cli);
    }
  });

  it('writes no re-export for a name that was not imported by name', () => {
    const content = "import * as ns from './a';\nconst own = 1;\nexport { own, ns, missing };\n";

    expect(parseModuleStatements('i.ts', content).map((s) => s.content)).toEqual(["import * as ns from './a';"]);
  });
});
