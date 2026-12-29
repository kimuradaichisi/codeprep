/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, expect, it } from 'vitest';
import type { RecommendationRecord } from '../../../domain/context-pack/Recommendation';
import type { RipgrepMatch } from '../../ports';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { AnalyzeImpactUseCase } from '../AnalyzeImpactUseCase';
import { InspectRepositoryTargetUseCase } from '../InspectRepositoryTargetUseCase';
import { RelatedRepositoryTargetsUseCase } from '../RelatedRepositoryTargetsUseCase';

const TARGET = 'src/core/domain/widget.ts';
const IMPORT_LINE = "import x from '../domain/widget';";

type Setup = Readonly<{
  referencing?: readonly string[];
  dependencies?: readonly string[];
  coChanged?: readonly string[];
  warning?: boolean;
}>;

const files = (count: number, dir = 'src/core/use'): string[] =>
  Array.from({ length: count }, (_, i) => `${dir}/ref${String(i).padStart(2, '0')}.ts`);

const match = (relativePath: string): RipgrepMatch => ({
  relativePath,
  excerpts: [{ startLine: 1, endLine: 1, content: IMPORT_LINE }],
});

const searchPort = (setup: Setup): RepositoryAnalysisPorts['ripgrep'] => ({
  search: async (_project, query) => ({
    matches: query === '\\bwidget\\b' ? (setup.referencing ?? []).map(match) : [],
    ...(setup.warning ? { warning: { kind: 'rgFailure' as const, projectId: 'p', message: 'failed' } } : {}),
  }),
});

const coChange = (paths: readonly string[]): RepositoryAnalysisPorts['gitCoChange'] => ({
  recommend: async () =>
    paths.map((relativePath) => ({ relativePath, reason: { score: 1, detail: 'shared' } }) as RecommendationRecord),
});

const portsFor = (setup: Setup): RepositoryAnalysisPorts => ({
  project: { id: 'p', name: 'p', rootPath: '/repo' },
  filesPort: { list: async () => [TARGET, ...(setup.referencing ?? [])].map((relativePath) => ({ relativePath, size: 1 })) },
  fileContentPort: { canRead: async () => true, read: async () => '' },
  dependencyScanner: { findDependencies: async () => [...(setup.dependencies ?? [])] } as never,
  ripgrep: searchPort(setup),
  gitCoChange: coChange(setup.coChanged ?? []),
});

const input = { targetType: 'file', target: TARGET } as const;
const related = (setup: Setup, extra: Readonly<{ limit?: number; direction?: 'incoming' | 'outgoing' }> = {}) =>
  new RelatedRepositoryTargetsUseCase(portsFor(setup)).execute({ ...input, ...extra });
const inspect = (setup: Setup) => new InspectRepositoryTargetUseCase(portsFor(setup)).execute(input);
const impact = (setup: Setup, limit?: number) =>
  new AnalyzeImpactUseCase(portsFor(setup)).execute({ ...input, limit });

const pathsOf = (candidates: readonly Readonly<{ path?: string }>[]) => candidates.map((c) => c.path);
const deps = (count: number): string[] => files(count, 'src/lib/dep');

describe('related: warnings', () => {
  it('has none when nothing is cut, including exactly at the limit', async () => {
    expect((await related({ referencing: files(3) })).warnings).toEqual([]);
    expect((await related({ referencing: files(5) }, { limit: 5 })).warnings).toEqual([]);
    expect((await related({ referencing: files(30) }, { limit: 30 })).warnings).toEqual([]);
  });

  it('reports the found and returned counts one over the limit', async () => {
    const result = await related({ referencing: files(6) }, { limit: 5 });

    expect(result.warnings).toEqual(['RESULTS_TRUNCATED: Returned 5 of 6 related files. Raise the limit to see more.']);
  });

  it('counts the referencing files that the reference limit cut', async () => {
    const result = await related({ referencing: files(31) }, { limit: 50 });

    expect(result.count).toBe(30);
    expect(result.warnings).toEqual([
      'RESULTS_TRUNCATED: Returned 30 of 31 related files (referencing files: 31 found, 30 used).',
    ]);
  });

  it('warns once when both the reference limit and the result limit cut', async () => {
    const result = await related({ referencing: files(45), dependencies: deps(2) });

    expect(result.warnings).toEqual([
      'RESULTS_TRUNCATED: Returned 20 of 47 related files (referencing files: 45 found, 30 used). Raise the limit to see more.',
    ]);
  });

  it('does not count referencing files for dependencies only', async () => {
    const result = await related({ referencing: files(45), dependencies: deps(2) }, { direction: 'outgoing' });

    expect(result.warnings).toEqual([]);
  });

  it('does not write a count as exact when a search failed', async () => {
    const result = await related({ referencing: files(6), warning: true }, { limit: 5 });

    expect(result.warnings[0]).toMatch(/^RIPGREP_FAILED:/);
    expect(result.warnings[1]).toContain('Returned 5 of at least 6 related files');
  });
});

describe('related: slots for dependencies and referencing files', () => {
  const count = async (setup: Setup, limit: number) => {
    const paths = pathsOf((await related(setup, { limit })).candidates) as string[];
    return [paths.filter((p) => p.includes('/dep/')).length, paths.filter((p) => p.includes('/use/')).length];
  };

  it('keeps both when there are many of each', async () => {
    const both = { referencing: files(45), dependencies: deps(40) };

    expect(await count(both, 20)).toEqual([10, 10]);
    expect(await count(both, 5)).toEqual([2, 3]);
    expect(await count(both, 2)).toEqual([1, 1]);
  });

  it('gives unused slots to the other side', async () => {
    expect(await count({ referencing: files(45), dependencies: deps(3) }, 20)).toEqual([3, 17]);
    expect(await count({ referencing: files(3), dependencies: deps(40) }, 20)).toEqual([17, 3]);
    expect(await count({ referencing: files(45) }, 20)).toEqual([0, 20]);
    expect(await count({ dependencies: deps(40) }, 20)).toEqual([20, 0]);
  });

  it('returns the top-ranked candidate for limit 1', async () => {
    const result = await related({ referencing: files(3), dependencies: deps(3) }, { limit: 1 });

    expect(pathsOf(result.candidates)).toEqual(['src/core/use/ref00.ts']);
    expect(result.candidates[0]?.rank).toBe(1);
  });
});

describe('equal scores prefer files near the target', () => {
  const near = files(2, 'src/core/domain');
  const middle = files(2, 'src/core/use');
  const far = files(40, 'apps/desktop');
  const setup = { referencing: [...far, ...middle, ...near] };

  it('orders inspect, related and impact by shared directories, then by path', async () => {
    const expected = [...near, ...middle, far[0]];

    expect(pathsOf((await related(setup)).candidates).slice(0, 5)).toEqual(expected);
    expect(pathsOf((await inspect(setup)).result.related).slice(0, 5)).toEqual(expected);
    expect(pathsOf((await impact(setup)).impactCandidates).slice(0, 5)).toEqual(expected);
  });

  it('keeps the near files under the reference limit and repeats the same result', async () => {
    const first = await inspect(setup);

    expect(first.result.relations.map((r) => r.sourcePath)).toEqual(expect.arrayContaining([...near, ...middle]));
    expect(await inspect({ referencing: [...setup.referencing].reverse() })).toEqual(first);
  });
});

describe('inspect: warnings', () => {
  it('has none for 20 files', async () => {
    expect((await inspect({ referencing: files(20) })).warnings).toEqual([]);
  });

  it('reports the related list at 21 files and the relations at 31', async () => {
    expect((await inspect({ referencing: files(21) })).warnings).toEqual([
      'RESULTS_TRUNCATED: related includes 20 of 21 related files (fixed limit).',
    ]);
    expect((await inspect({ referencing: files(31) })).warnings).toEqual([
      'RESULTS_TRUNCATED: relations includes 30 of 31 referencing files (fixed limit).',
      'RESULTS_TRUNCATED: related includes 20 of 31 related files (fixed limit).',
    ]);
  });
});

describe('impact: warnings', () => {
  const tooMany = 'RESULTS_TRUNCATED: Indirect dependents were searched through only 3 of';

  it('has none when three referencing files or fewer are all returned', async () => {
    expect((await impact({ referencing: files(3) }, 3)).warnings).toEqual([]);
  });

  it('says that indirect dependents were searched only through some files', async () => {
    const result = await impact({ referencing: files(4) });

    expect(result.warnings).toEqual([`${tooMany} 4 eligible referencing files; more may exist.`]);
  });

  it('reports every cut in one warning', async () => {
    const result = await impact({ referencing: files(45), coChanged: files(7, 'docs') });

    expect(result.warnings).toEqual([
      'RESULTS_TRUNCATED: Returned 25 of at least 52 impact candidates (referencing files: 45 found, 30 used; co-changed documents: 7 found, 5 used). Raise the limit to see more.',
      `${tooMany} 30 eligible referencing files; more may exist.`,
    ]);
  });

  it('writes exact counts when every source was searched', async () => {
    const result = await impact({ coChanged: files(7, 'docs') });

    expect(result.warnings).toEqual([
      'RESULTS_TRUNCATED: Returned 5 of 7 impact candidates (co-changed documents: 7 found, 5 used).',
    ]);
  });
});
