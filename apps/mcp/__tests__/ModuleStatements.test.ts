/*
 * Copyright 2026 CodePrep Contributors
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runImpactCommand } from '../../cli/commands/analysisCommands';
import { handleImpact } from '../tools/analysisTools';
import type { McpContextContainer } from '../composition';
import { parseModuleStatements } from '../../../src/features/repository-context/infrastructure/code/TypeScriptModuleStatements';

const USE = "import { order } from './index';\norder;\n";
const CASES: Record<string, Record<string, string>> = {
  'a later line (#87)': {
    'src/b.ts': 'export const zzz = 1;\n',
    'src/index.ts': "export { order as b } from './b';\nexport { order } from './a';\n",
    'src/use.ts': USE,
  },
  'several lines (#88)': { 'src/index.ts': "export {\n  order,\n} from './a';\n", 'src/use.ts': USE },
  'several lines with a comment': { 'src/index.ts': "export {\n  // the order\n  order,\n} from './a';\n", 'src/use.ts': USE },
  'another name': {
    'src/index.ts': "export { order as total } from './a';\n",
    'src/use.ts': "import { total } from './index';\ntotal;\n",
  },
  'a file with a syntax error': { 'src/index.ts': "export {\n  order,\n} from './a';\nconst = ;\n", 'src/use.ts': USE },
};

describe('references through import and export statements (#87, #88)', { timeout: 30000 }, () => {
  let root = '';
  const write = (path: string, content: string) => writeFileSync(join(root, path), content);
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'codeprep-statements-'));
    mkdirSync(join(root, 'src'));
    write('src/a.ts', 'export const order = 1;\n');
  });
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  const request = () => ({ targetType: 'symbol' as const, target: 'order', file: 'src/a.ts', workspace: root });

  it.each(Object.keys(CASES))('inspect, related and impact follow %s', async (name) => {
    for (const [path, content] of Object.entries(CASES[name]!)) write(path, content);
    const c = createRepositoryContextContainer(root);
    const results = [await c.inspectUseCase.execute(request()), await c.relatedUseCase.execute(request()), await c.impactUseCase.execute(request())];
    for (const result of results.map((r) => JSON.stringify(r))) {
      expect(result).toContain('src/index.ts');
      expect(result).toContain('src/use.ts');
    }
  });

  it('does not take another name for a reference outside TypeScript and JavaScript', async () => {
    write('src/index.ts', "export { order as total } from './a';\n");
    write('src/total.py', 'total = 1\n');
    const result = await createRepositoryContextContainer(root).impactUseCase.execute(request());
    expect(JSON.stringify(result)).not.toContain('total.py');
  });

  it('judges a source over 1 MB by its first matching line only', async () => {
    write('src/index.ts', `export {\n  order,\n} from './a';\n// ${'x'.repeat(1_000_000)}\n`);
    write('src/use.ts', USE);
    const result = JSON.stringify(await createRepositoryContextContainer(root).impactUseCase.execute(request()));
    expect(result).toContain('src/index.ts');
    expect(result).not.toContain('src/use.ts');
  });

  it.each(Object.keys(CASES))('CLI and MCP give the same impact for %s', async (name) => {
    for (const [path, content] of Object.entries(CASES[name]!)) write(path, content);
    const factory = () => createRepositoryContextContainer(root);
    const output = join(root, 'impact.out');
    await runImpactCommand({ argv: ['symbol', 'order', '--file', 'src/a.ts'], workspace: root, output, quiet: true }, factory);
    const cli = JSON.parse(readFileSync(output, 'utf8')) as { impactCandidates: unknown; target: unknown };
    rmSync(output);
    const mcp = await handleImpact(factory() as unknown as McpContextContainer, { target: 'order', targetType: 'symbol', file: 'src/a.ts' });
    expect(mcp).toMatchObject({ target: cli.target, impactCandidates: cli.impactCandidates });
    expect(JSON.stringify(cli)).toContain('src/use.ts');
  });

  it('gives each statement on one line with the line it starts on', () => {
    const source = "// note\nimport type {\n  A as B,\n} from './a';\nexport * from './b';\n";
    expect(parseModuleStatements('x.ts', source)).toEqual([
      { startLine: 2, content: "import { A as B } from './a';" },
      { startLine: 5, content: "export * from './b';" },
    ]);
  });
});
