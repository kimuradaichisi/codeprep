/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, expect, it } from 'vitest';
import type { RipgrepMatch } from '../../ports';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { AnalyzeImpactUseCase } from '../AnalyzeImpactUseCase';
import { InspectRepositoryTargetUseCase } from '../InspectRepositoryTargetUseCase';
import { RelatedRepositoryTargetsUseCase } from '../RelatedRepositoryTargetsUseCase';

type Reorder = <T>(items: readonly T[]) => readonly T[];
type Repository = Readonly<Record<string, readonly [string, string][]>>;

const ORDERS: readonly Reorder[] = [
  (items) => items,
  (items) => [...items].reverse(),
  (items) => [...items.slice(17), ...items.slice(0, 17)],
  (items) => [...items.filter((_, i) => i % 2 === 1), ...items.filter((_, i) => i % 2 === 0)],
];

const match = ([relativePath, content]: [string, string]): RipgrepMatch => ({
  relativePath,
  excerpts: [{ startLine: 1, endLine: 1, content }],
});

function portsFor(repository: Repository, reorder: Reorder): RepositoryAnalysisPorts {
  const paths = new Set(Object.values(repository).flat().map(([path]) => path));
  return {
    project: { id: 'p', name: 'p', rootPath: '/repo' },
    filesPort: { list: async () => [...paths].sort().map((relativePath) => ({ relativePath, size: 1 })) },
    fileContentPort: { canRead: async () => true, read: async () => '' },
    ripgrep: {
      search: async (_project, query) => ({
        matches: reorder((repository[query.replace(/\\b/g, '')] ?? []).map(match)),
      }),
    },
  };
}

async function inEveryOrder<T>(
  repository: Repository,
  run: (ports: RepositoryAnalysisPorts) => Promise<T>
): Promise<readonly T[]> {
  return Promise.all(ORDERS.map((reorder) => run(portsFor(repository, reorder))));
}

function expectSameResults<T>(results: readonly T[]): T {
  for (const result of results) expect(result).toEqual(results[0]);
  return results[0]!;
}

const numbered = (count: number, line: (n: string) => [string, string]): [string, string][] =>
  Array.from({ length: count }, (_, i) => line(String(i).padStart(2, '0')));

const CALLERS = numbered(5, (n) => [`src/use/call${n}.ts`, 'widget();']);
const IMPORTERS = numbered(8, (n) => [`src/use/import${n}.ts`, "import x from '../widget';"]);
const WEAK = numbered(40, (n) => [`docs/note${n}.md`, 'widget']);
const STRONG_PATHS = [...CALLERS, ...IMPORTERS].map(([path]) => path);

const indirectOf = (base: string): [string, string][] =>
  numbered(4, (n) => [`src/indirect/${base}-${n}.ts`, base]);

const fileRepository: Repository = {
  widget: [['src/widget.ts', ''], ...WEAK, ...IMPORTERS, ...CALLERS],
  ...Object.fromEntries(STRONG_PATHS.map((p) => p.slice(8, -3)).map((b) => [b, indirectOf(b)])),
};

const fileInput = { targetType: 'file', target: 'src/widget.ts' } as const;

describe('analysis results do not depend on the search order', () => {
  it('inspect keeps the strongest references when more than 30 files match', async () => {
    const results = await inEveryOrder(fileRepository, (ports) =>
      new InspectRepositoryTargetUseCase(ports).execute(fileInput)
    );

    const sources = expectSameResults(results).result.relations.map((r) => r.sourcePath);
    expect(sources).toHaveLength(30);
    expect(sources).toEqual(expect.arrayContaining(STRONG_PATHS));
  });

  it('related returns the same candidates', async () => {
    const results = await inEveryOrder(fileRepository, (ports) =>
      new RelatedRepositoryTargetsUseCase(ports).execute({ ...fileInput, limit: 30 })
    );

    const paths = expectSameResults(results).candidates.map((c) => c.path);
    expect(paths).toEqual(expect.arrayContaining(STRONG_PATHS));
  });

  it('impact returns the same direct and indirect candidates', async () => {
    const results = await inEveryOrder(fileRepository, (ports) =>
      new AnalyzeImpactUseCase(ports).execute({ ...fileInput, limit: 50 })
    );

    const paths = expectSameResults(results).impactCandidates.map((c) => c.path);
    expect(paths).toEqual(expect.arrayContaining([...STRONG_PATHS, 'src/indirect/call00-00.ts']));
  });
});

const reexport: [string, string][] = [
  ['src/a/one.ts', "export { Widget } from '../widget';"],
  ['src/b/two.ts', "export { Widget } from '../widget';"],
];

const symbolRepository: Repository = {
  Widget: [
    ['src/widget.ts', 'export class Widget {}'],
    ...reexport,
    // Matches both re-exports, so the parent that is found first owns this hop.
    ['src/c.ts', "export * from './a/one'; export { Widget } from './b/two';"],
    ...numbered(40, (n) => [`src/use/s${n}.ts`, "import { Widget } from '../a/one';"]),
  ],
  Twin: [
    ['src/y.ts', 'export class Twin {}'],
    ['src/x.ts', 'export class Twin {}'],
  ],
};

describe('symbol analysis does not depend on the search order', () => {
  it('impact builds the same re-export chain', async () => {
    const results = await inEveryOrder(symbolRepository, (ports) =>
      new AnalyzeImpactUseCase(ports).execute({ targetType: 'symbol', target: 'Widget', limit: 50 })
    );

    expectSameResults(results);
  });

  it('lists ambiguous declarations in the same order', async () => {
    const results = await inEveryOrder(symbolRepository, (ports) =>
      new InspectRepositoryTargetUseCase(ports)
        .execute({ targetType: 'symbol', target: 'Twin' })
        .then(() => [], (error: { candidates?: unknown }) => error.candidates)
    );

    expect(expectSameResults(results)).toEqual([
      { path: 'src/x.ts', line: 1 },
      { path: 'src/y.ts', line: 1 },
    ]);
  });
});
