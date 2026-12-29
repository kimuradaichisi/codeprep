import { describe, expect, it } from 'vitest';
import { BuildTaskContextUseCase } from '../context-pack/BuildTaskContextUseCase';
import type { BuildTaskContextPorts } from '../context-pack/taskContextPorts';
import { DependencyScanner } from '../../../engine/application/DependencyScanner';
import { fakeFormatter } from './fakeFormatter';

const sources: Record<string, string> = {
  'src/order.ts': "import './refund';\nimport './policy';\nimport './money.js';\nimport './gone';\nimport 'lodash';",
  'src/refund.ts': "import './order';\n// REFUND",
  'src/policy/index.ts': '// POLICY',
  'src/money.ts': '// MONEY',
};

const build = (entryPoints: readonly string[], files: Record<string, string> = sources, tokenLimit?: number) => {
  const ports: BuildTaskContextPorts = {
    projects: { getByIds: async () => [{ id: 'p1', name: 'p', rootPath: '/r' }] } as unknown as BuildTaskContextPorts['projects'],
    files: { list: async () => Object.keys(files).map((relativePath) => ({ relativePath, size: 1 })) },
    fileContent: { canRead: async () => true, read: async (_p, rel) => files[rel.replace(/\\/g, '/')] },
    formatter: fakeFormatter,
    dependencyScanner: new DependencyScanner(),
  };
  const taskContext = { projectId: 'p1', task: 't', entryPoints };
  return new BuildTaskContextUseCase(ports).execute({ taskContext, tokenLimit });
};
const paths = async (result: ReturnType<typeof build>) => (await result).manifest.entries.map((e) => e.relativePath);

describe('BuildTaskContextUseCase dependencies', () => {
  it('lists the imported files that exist and puts their content in the pack', async () => {
    const result = await build(['src/order.ts']);
    expect(result.manifest.entries.map((e) => `${e.relativePath}:${e.role}`)).toEqual([
      'src/order.ts:target',
      'src/money.ts:dependency',
      'src/policy/index.ts:dependency',
      'src/refund.ts:dependency',
    ]);
    for (const body of ['// REFUND', '// POLICY', '// MONEY']) expect(result.content).toContain(body);
  });

  it('does not repeat an entry point that is imported by another one in a cycle', async () => {
    expect(await paths(build(['src\\order.ts', 'src/refund.ts']))).toEqual([
      'src/refund.ts',
      'src\\order.ts',
      'src/money.ts',
      'src/policy/index.ts',
    ]);
  });

  it('returns an empty pack for an empty task in an empty workspace', async () => {
    expect(await paths(build([], {}))).toEqual([]);
  });

  it('rejects an entry point in an empty workspace', async () => {
    await expect(build(['src/order.ts'], {})).rejects.toThrow('Entry point not found');
  });

  it('keeps a dependency and leaves out the test and the rule first', async () => {
    const files = { 'src/order.ts': "import './refund';", 'src/refund.ts': 'r'.repeat(400), 'AGENTS.md': 'a'.repeat(400), 'src/order.test.ts': 't'.repeat(400) };
    const result = await build(['src/order.ts'], files, 220);
    expect(result.manifest.entries.map((e) => e.relativePath)).toEqual(['src/order.ts', 'src/refund.ts']);
    expect(result.manifest.omittedEntries?.map((e) => e.relativePath)).toEqual(['AGENTS.md', 'src/order.test.ts']);
  });
});
