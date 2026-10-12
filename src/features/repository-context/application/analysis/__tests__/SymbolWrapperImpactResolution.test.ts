/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, vi } from 'vitest';
import type { Project } from '../../../domain/Project';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { AnalyzeImpactUseCase } from '../AnalyzeImpactUseCase';
import { aggregateCandidates, type RawRelationCandidate } from '../CandidateAggregator';

function createWrapperFixturePorts(): RepositoryAnalysisPorts {
  const project: Project = {
    id: 'test-wrapper-repo',
    name: 'WrapperRepo',
    rootPath: 'D:/work/repo',
  };

  const files = [
    { relativePath: 'packages/config/package.json', size: 100 },
    { relativePath: 'packages/config/src/parse.ts', size: 100 },
    { relativePath: 'packages/config/src/index.ts', size: 100 },
    { relativePath: 'packages/cli/src/utils/read-config.ts', size: 100 },
    { relativePath: 'packages/cli/src/commands/add/index.ts', size: 100 },
    { relativePath: 'packages/cli/src/commands/other/index.ts', size: 100 },
    { relativePath: 'packages/other-pkg/src/standalone.ts', size: 100 },
    { relativePath: 'packages/other-pkg/src/user.ts', size: 100 },
    { relativePath: 'eslint.config.js', size: 100 },
    { relativePath: 'tsdown.config.ts', size: 100 },
  ];

  const fileContents: Record<string, string> = {
    'packages/config/package.json': JSON.stringify({ name: '@changesets/config', main: 'src/index.ts' }),
    'packages/config/src/parse.ts': 'export async function readConfig() {}\nexport async function writeConfig() {}',
    'packages/config/src/index.ts': 'export { readConfig, writeConfig } from "./parse";',
    'packages/cli/src/utils/read-config.ts': [
      'import { readConfig as origReadConfig } from "@changesets/config";',
      'export async function readConfig(pkg: any) { return origReadConfig(); }',
      'export async function unrelatedHelper() {}',
    ].join('\n'),
    'packages/cli/src/commands/add/index.ts': [
      'import { readConfig } from "../../utils/read-config.ts";',
      'export async function add() { await readConfig(); }',
    ].join('\n'),
    'packages/cli/src/commands/other/index.ts': [
      'import { unrelatedHelper } from "../../utils/read-config.ts";',
      'export async function other() { await unrelatedHelper(); }',
    ].join('\n'),
    'packages/other-pkg/src/standalone.ts': 'export async function readConfig() { return "other"; }',
    'packages/other-pkg/src/user.ts': 'import { readConfig } from "./standalone.ts";\nexport function run() { readConfig(); }',
    'eslint.config.js': 'module.exports = { rules: { "import/index": "error" } };',
    'tsdown.config.ts': 'export default { entry: ["src/index.ts"] };',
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

describe('Phase 7N-F: Bounded Symbol-Aware Impact Resolution', () => {
  it('resolves wrapper consumer command and avoids generic basename explosion', async () => {
    const ports = createWrapperFixturePorts();
    const useCase = new AnalyzeImpactUseCase(ports);
    const res = await useCase.execute({
      targetType: 'symbol',
      target: 'readConfig',
      file: 'packages/config/src/parse.ts',
    });

    expect(res.ok).toBe(true);
    const candidatePaths = res.impactCandidates.map((c) => c.path);

    // Direct Re-export
    expect(candidatePaths).toContain('packages/config/src/index.ts');

    // Direct Wrapper
    expect(candidatePaths).toContain('packages/cli/src/utils/read-config.ts');

    // 1. MUST capture wrapper consumer (commands/add/index.ts) with real indirect edges
    expect(candidatePaths).toContain('packages/cli/src/commands/add/index.ts');
    const addCandidate = res.impactCandidates.find((c) => c.path === 'packages/cli/src/commands/add/index.ts');
    expect(addCandidate).toBeDefined();

    // 1a. MUST NOT fabricate direct import edge from commands/add/index.ts to parse.ts
    const fakeDirectEdge = addCandidate?.evidence.find(
      (e) => e.path === 'packages/cli/src/commands/add/index.ts' && e.relatedPath === 'packages/config/src/parse.ts'
    );
    expect(fakeDirectEdge).toBeUndefined();

    // 1b. MUST record real edge from commands/add/index.ts to read-config.ts
    const realHopEdge = addCandidate?.evidence.find(
      (e) => e.path === 'packages/cli/src/commands/add/index.ts' && e.relatedPath === 'packages/cli/src/utils/read-config.ts'
    );
    expect(realHopEdge).toBeDefined();
    expect(realHopEdge?.kind).toBe('imports');

    // 1c. MUST be able to reconstruct path to parse.ts through evidence chain
    const wrapperHop = addCandidate?.evidence.find(
      (e) => e.path === 'packages/cli/src/utils/read-config.ts' && e.relatedPath === 'packages/config/src/index.ts'
    );
    expect(wrapperHop).toBeDefined();
    expect(wrapperHop?.kind).toBe('wrapper');

    const reexportHop = addCandidate?.evidence.find(
      (e) => e.path === 'packages/config/src/index.ts' && e.relatedPath === 'packages/config/src/parse.ts'
    );
    expect(reexportHop).toBeDefined();
    expect(reexportHop?.kind).toBe('reexports');

    // 1d. Reason code must distinguish indirect import from direct import
    expect(addCandidate?.reasons).toContain('indirect:wrapped-import');
    expect(addCandidate?.reasons).not.toContain('incoming:imports');

    // 2. MUST NOT capture unrelated symbol consumer (commands/other/index.ts)
    expect(candidatePaths).not.toContain('packages/cli/src/commands/other/index.ts');

    // 3. MUST NOT misidentify unrelated symbols as wrapper / resolved imports
    const standaloneCandidate = res.impactCandidates.find((c) => c.path === 'packages/other-pkg/src/standalone.ts');
    expect(standaloneCandidate?.reasons).not.toContain('incoming:imports');
    expect(standaloneCandidate?.reasons).not.toContain('incoming:reexports');
    const userCandidate = res.impactCandidates.find((c) => c.path === 'packages/other-pkg/src/user.ts');
    expect(userCandidate?.reasons).not.toContain('incoming:imports');
    expect(userCandidate?.reasons).not.toContain('incoming:reexports');

    // 4. MUST NOT explode to generic config/scripts (eslint.config.js, tsdown.config.ts)
    expect(candidatePaths).not.toContain('eslint.config.js');
    expect(candidatePaths).not.toContain('tsdown.config.ts');
  });

  it('preserves both direct and indirect candidates in aggregator without loss', () => {
    const raw: RawRelationCandidate[] = [
      {
        path: 'src/direct.ts',
        relationType: 'imports',
        direction: 'incoming',
        score: 80,
        role: 'IMPLEMENTATION',
        projectionRole: 'PRIMARY',
        reason: 'incoming:imports',
        evidence: [{ kind: 'imports', path: 'src/direct.ts', relatedPath: 'src/target.ts' }],
      },
      {
        path: 'src/direct.ts',
        relationType: 'unresolved-reference',
        direction: 'incoming',
        score: 40,
        role: 'IMPLEMENTATION',
        projectionRole: 'PRIMARY',
        reason: 'incoming:unresolved-reference',
        evidence: [{ kind: 'unresolved-reference', path: 'src/direct.ts', relatedPath: 'src/target.ts' }],
      },
      {
        path: 'src/indirect.ts',
        relationType: 'imports',
        direction: 'incoming',
        score: 78,
        role: 'IMPLEMENTATION',
        projectionRole: 'PRIMARY',
        reason: 'indirect:wrapped-import',
        evidence: [
          { kind: 'imports', path: 'src/indirect.ts', relatedPath: 'src/wrapper.ts' },
          { kind: 'wrapper', path: 'src/wrapper.ts', relatedPath: 'src/target.ts' },
        ],
      },
    ];

    const aggregated = aggregateCandidates(raw);
    expect(aggregated).toHaveLength(2);

    const direct = aggregated.find((c) => c.path === 'src/direct.ts');
    expect(direct).toBeDefined();
    expect(direct?.score).toBe(80);
    expect(direct?.reasons).toEqual(['incoming:imports']);
    expect(direct?.evidence).toHaveLength(1);

    const indirect = aggregated.find((c) => c.path === 'src/indirect.ts');
    expect(indirect).toBeDefined();
    expect(indirect?.score).toBe(78);
    expect(indirect?.reasons).toEqual(['indirect:wrapped-import']);
    expect(indirect?.evidence).toHaveLength(2);

    expect(aggregated[0]?.path).toBe('src/direct.ts');
    expect(aggregated[1]?.path).toBe('src/indirect.ts');
  });

  it('guarantees determinism across repeated impact executions', async () => {
    const ports = createWrapperFixturePorts();
    const useCase = new AnalyzeImpactUseCase(ports);
    const run1 = await useCase.execute({ targetType: 'symbol', target: 'readConfig', file: 'packages/config/src/parse.ts' });
    const run2 = await useCase.execute({ targetType: 'symbol', target: 'readConfig', file: 'packages/config/src/parse.ts' });

    expect(run1.impactCandidates.map((c) => c.path)).toEqual(run2.impactCandidates.map((c) => c.path));
    expect(run1.impactCandidates.map((c) => c.score)).toEqual(run2.impactCandidates.map((c) => c.score));
  });
});
