/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi } from 'vitest';
import type { Project } from '../../../domain/Project';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { AnalyzeImpactUseCase } from '../AnalyzeImpactUseCase';
import { InspectRepositoryTargetUseCase } from '../InspectRepositoryTargetUseCase';

function createMonorepoFixturePorts(): RepositoryAnalysisPorts {
  const project: Project = {
    id: 'test-mono',
    name: 'MonoRepo',
    rootPath: 'D:/work/monorepo',
  };

  const files = [
    { relativePath: 'packages/pkg-a/package.json', size: 100 },
    { relativePath: 'packages/pkg-a/src/impl.ts', size: 100 },
    { relativePath: 'packages/pkg-a/src/index.ts', size: 100 },
    { relativePath: 'packages/pkg-a/src/public.ts', size: 100 },
    { relativePath: 'packages/pkg-b/package.json', size: 100 },
    { relativePath: 'packages/pkg-b/src/use.ts', size: 100 },
    { relativePath: 'packages/pkg-b/src/other.ts', size: 100 },
    { relativePath: 'packages/pkg-b/src/alias.ts', size: 100 },
    { relativePath: 'site/config.ts', size: 100 },
  ];

  const fileContents: Record<string, string> = {
    'packages/pkg-a/package.json': JSON.stringify({ name: '@mono/pkg-a', main: 'src/index.ts' }),
    'packages/pkg-a/src/impl.ts': 'export function foo() {}\nexport function bar() {}',
    'packages/pkg-a/src/index.ts': 'export { foo } from "./impl";\nexport { bar } from "./impl";',
    'packages/pkg-a/src/public.ts': 'export { foo } from "./index";',
    'packages/pkg-b/package.json': JSON.stringify({ name: '@mono/pkg-b' }),
    'packages/pkg-b/src/use.ts': 'import { foo } from "@mono/pkg-a";',
    'packages/pkg-b/src/other.ts': 'import { bar } from "@mono/pkg-a";',
    'packages/pkg-b/src/alias.ts': 'import { foo as localFoo } from "@mono/pkg-a";',
    'site/config.ts': 'import { bar } from "@mono/pkg-a";\nconsole.log(bar);',
  };

  const filesPort = {
    list: vi.fn().mockResolvedValue(files),
  };

  const fileContentPort = {
    canRead: vi.fn().mockResolvedValue(true),
    read: vi.fn().mockImplementation(async (_p, path) => fileContents[path] ?? ''),
  };

  const ripgrep = {
    search: vi.fn().mockImplementation(async (_p, query: string) => {
      const matches: Array<{ relativePath: string; excerpts: Array<{ startLine: number; endLine: number; content: string }> }> = [];
      const term = query.replace(/^\\b|\\b$/g, '');
      for (const [p, content] of Object.entries(fileContents)) {
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i]!.includes(term)) {
            matches.push({
              relativePath: p,
              excerpts: [{ startLine: i + 1, endLine: i + 1, content: lines[i]! }],
            });
          }
        }
      }
      return { matches };
    }),
  };

  return {
    project,
    filesPort: filesPort as any,
    fileContentPort: fileContentPort as any,
    ripgrep: ripgrep as any,
    dependencyScanner: { findDependencies: vi.fn().mockResolvedValue([]) } as any,
  };
}

describe('Phase 7N-E: Workspace Package Symbol Resolution & Symbol-Preserving Impact', () => {
  it('A & C: resolves workspace named import and alias import for target symbol', async () => {
    const ports = createMonorepoFixturePorts();
    const useCase = new AnalyzeImpactUseCase(ports);
    const res = await useCase.execute({
      targetType: 'symbol',
      target: 'foo',
      file: 'packages/pkg-a/src/impl.ts',
    });

    expect(res.ok).toBe(true);
    const candidatePaths = res.impactCandidates.map((c) => c.path);

    // Direct re-exports
    expect(candidatePaths).toContain('packages/pkg-a/src/index.ts');

    // Case A: Workspace named import
    expect(candidatePaths).toContain('packages/pkg-b/src/use.ts');
    const useCandidate = res.impactCandidates.find((c) => c.path === 'packages/pkg-b/src/use.ts');
    expect(useCandidate?.projectionRole).toBe('PRIMARY');
    expect(useCandidate?.reasons).toContain('incoming:imports');

    // Case C: Alias import
    expect(candidatePaths).toContain('packages/pkg-b/src/alias.ts');
    const aliasCandidate = res.impactCandidates.find((c) => c.path === 'packages/pkg-b/src/alias.ts');
    expect(aliasCandidate?.projectionRole).toBe('PRIMARY');
  });

  it('B & D: excludes same-package different-symbol import and barrel-leakage consumers', async () => {
    const ports = createMonorepoFixturePorts();
    const useCase = new AnalyzeImpactUseCase(ports);
    const res = await useCase.execute({
      targetType: 'symbol',
      target: 'foo',
      file: 'packages/pkg-a/src/impl.ts',
    });

    const candidatePaths = res.impactCandidates.map((c) => c.path);

    // Case B: other.ts imports { bar } from @mono/pkg-a, not foo -> MUST NOT BE INCLUDED
    expect(candidatePaths).not.toContain('packages/pkg-b/src/other.ts');

    // Case D: site/config.ts imports { bar } from @mono/pkg-a -> MUST NOT BE INCLUDED
    expect(candidatePaths).not.toContain('site/config.ts');
  });

  it('E: preserves symbol identity across multi-hop re-export chain', async () => {
    const ports = createMonorepoFixturePorts();
    const useCase = new InspectRepositoryTargetUseCase(ports);
    const res = await useCase.execute({
      targetType: 'symbol',
      target: 'foo',
      file: 'packages/pkg-a/src/impl.ts',
    });

    expect(res.ok).toBe(true);
    const reexportSources = res.result.relations
      .filter((r) => r.relationType === 'reexports')
      .map((r) => r.sourcePath);

    // Both index.ts (hop 1) and public.ts (hop 2) reexport foo
    expect(reexportSources).toContain('packages/pkg-a/src/index.ts');
    expect(reexportSources).toContain('packages/pkg-a/src/public.ts');
  });

  it('F: guarantees determinism across repeated executions', async () => {
    const ports = createMonorepoFixturePorts();
    const useCase = new AnalyzeImpactUseCase(ports);
    const run1 = await useCase.execute({
      targetType: 'symbol',
      target: 'foo',
      file: 'packages/pkg-a/src/impl.ts',
    });
    const run2 = await useCase.execute({
      targetType: 'symbol',
      target: 'foo',
      file: 'packages/pkg-a/src/impl.ts',
    });

    expect(JSON.stringify(run1)).toBe(JSON.stringify(run2));
  });
});
