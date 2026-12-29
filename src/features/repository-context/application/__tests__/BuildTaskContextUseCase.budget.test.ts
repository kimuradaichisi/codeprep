import { describe, expect, it } from 'vitest';
import { BuildTaskContextUseCase } from '../context-pack/BuildTaskContextUseCase';
import { createTaskContext } from '../../domain/context-pack/TaskContext';
import type { BuildTaskContextPorts } from '../context-pack/taskContextPorts';
import { fakeFormatter } from './fakeFormatter';

const files: Record<string, () => Promise<string | undefined>> = {
  'src/a.ts': async () => `// ${'注文の返品処理。'.repeat(100)}`,
  'AGENTS.md': async () => 'rule '.repeat(400),
  'src/a.test.ts': async () => { throw new Error('EACCES'); },
  'src/dep.ts': async () => undefined,
};

const ports: BuildTaskContextPorts = {
  projects: { getByIds: async () => [{ id: 'p1', name: 'p', rootPath: '/repo' }] },
  // The listed size is deliberately wrong: the budget must come from the packed text.
  files: { list: async () => Object.keys(files).map((relativePath) => ({ relativePath, size: 1 })) },
  fileContent: { canRead: async () => true, read: async (_p, rel) => files[rel]?.() },
  dependencyScanner: { findDependencies: async () => ['src/dep.ts'] } as unknown as BuildTaskContextPorts['dependencyScanner'],
  formatter: fakeFormatter,
};

const build = (tokenLimit?: number) =>
  new BuildTaskContextUseCase(ports).execute({ taskContext: createTaskContext('p1', 't', ['src/a.ts']), tokenLimit });

describe('BuildTaskContextUseCase token budget', () => {
  it('measures the packed text, not the listed file sizes', async () => {
    const { manifest, content } = await build();
    expect(manifest.budget.bytes).toBe(new TextEncoder().encode(content).byteLength);
    expect(manifest.budget.estimatedTokens).toBe(Math.ceil(manifest.budget.bytes / 4));
    expect(manifest.budget.estimatedTokens).toBeGreaterThan(1000);
    expect(manifest.omittedEntries).toBeUndefined();
  });

  it('omits files over the limit and keeps unreadable ones from failing the pack', async () => {
    const { manifest, content } = await build(800);
    expect(manifest.entries.map((e) => e.relativePath)).toEqual(['src/a.ts']);
    expect(manifest.omittedEntries?.map((e) => e.relativePath)).toEqual(['AGENTS.md', 'src/a.test.ts', 'src/dep.ts']);
    expect(content).not.toContain('rule rule');
    expect(manifest.budget.withinLimit).toBe(true);
  });

  it('includes the entry point even when it alone is over the limit', async () => {
    const { manifest, content } = await build(100);
    expect(manifest.entries.map((e) => e.role)).toEqual(['target']);
    expect(content).toContain('注文の返品処理。');
    expect(manifest.budget.withinLimit).toBe(false);
  });
});
