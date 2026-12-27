// src/features/repository-context/application/__tests__/PrepareTaskContextUseCase.test.ts
import { describe, expect, it, vi } from 'vitest';
import { PrepareTaskContextUseCase } from '../context-pack/PrepareTaskContextUseCase';
import type { DiscoverEntryPointCandidatesUseCase } from '../discovery/DiscoverEntryPointCandidatesUseCase';
import type { EnrichEntryPointCandidatesUseCase } from '../discovery/EnrichEntryPointCandidatesUseCase';
import type { BuildTaskContextUseCase } from '../context-pack/BuildTaskContextUseCase';
import type { ContextFormatterPort, FileContentPort } from '../ports';
import { Project } from '../../domain/Project';

describe('PrepareTaskContextUseCase', () => {
  const project: Project = { id: 'p1', name: 'TestProject', rootPath: 'D:/workspace' };

  const makeMockDiscover = (candidates: any[]) => ({
    execute: vi.fn().mockResolvedValue({ candidates, warnings: [] }),
  }) as unknown as DiscoverEntryPointCandidatesUseCase;

  const makeMockEnrich = (candidates: any[]) => ({
    execute: vi.fn().mockResolvedValue(candidates),
  }) as unknown as EnrichEntryPointCandidatesUseCase;

  const makeMockBuild = () => ({
    execute: vi.fn().mockResolvedValue({
      manifest: {
        projectId: 'p1',
        task: 'test',
        entryPoints: ['src/a.ts'],
        entries: [{ relativePath: 'src/a.ts', role: 'target', size: 100 }],
        budget: { bytes: 400, estimatedTokens: 100, limit: 40000, marginReserve: 0, withinLimit: true },
      },
      warnings: [],
    }),
  }) as unknown as BuildTaskContextUseCase;

  const makeMockContentPort = () => ({
    read: vi.fn().mockResolvedValue('export const a = 1;'),
  }) as unknown as FileContentPort;

  const makeMockFormatter = () => ({
    format: vi.fn().mockReturnValue('## src/a.ts\n```ts\nexport const a = 1;\n```'),
  }) as unknown as ContextFormatterPort;

  const makeCandidate = (file: string, score: number, supportScore: number) => ({
    candidate: { projectId: 'p1', relativePath: file, score, reasons: ['exactFilenameMatch'], matchedTerms: ['test'] },
    evidence: [],
    supportScore,
  });

  it('generates fast pack automatically when confidence is high', async () => {
    const highCandidates = [
      makeCandidate('src/a.ts', 100, 90),
      makeCandidate('src/b.ts', 20, 10),
    ];

    const build = makeMockBuild();
    const useCase = new PrepareTaskContextUseCase({
      project,
      discoverUseCase: makeMockDiscover(highCandidates),
      enrichUseCase: makeMockEnrich(highCandidates),
      buildContextUseCase: build,
      fileContentPort: makeMockContentPort(),
      formatter: makeMockFormatter(),
    });

    const result = await useCase.execute({ task: 'Fix specific bug in a.ts', tokenLimit: 1234 });

    expect(build.execute).toHaveBeenCalledWith(expect.objectContaining({ tokenLimit: 1234 }));
    expect(result.decision.decision).toBe('AUTO_FAST_PACK');
    expect(result.decision.requiresSelection).toBe(false);
    expect(result.contextPack).toBeDefined();
    expect(result.contextPack?.content).toContain('src/a.ts');
  });

  it('requires selection without context pack when confidence is medium or low', async () => {
    const mediumCandidates = [
      makeCandidate('src/a.ts', 60, 40),
      makeCandidate('src/b.ts', 58, 38),
    ];
    const useCase = new PrepareTaskContextUseCase({
      project,
      discoverUseCase: makeMockDiscover(mediumCandidates),
      enrichUseCase: makeMockEnrich(mediumCandidates),
      buildContextUseCase: makeMockBuild(),
      fileContentPort: makeMockContentPort(),
      formatter: makeMockFormatter(),
    });

    const result = await useCase.execute({ task: 'Explore something ambiguous' });

    expect(result.decision.decision).toBe('MANUAL_SELECTION_REQUIRED');
    expect(result.decision.requiresSelection).toBe(true);
    expect(result.contextPack).toBeUndefined();
  });

  it('keeps pinned files within maxCandidates and passes the token limit to the pack', async () => {
    const candidate = (file: string, reason: string) => ({
      projectId: 'p1', relativePath: file, score: 100, reasons: [reason], matchedTerms: [],
    });
    const discover = makeMockDiscover([
      candidate('src/a.ts', 'exactFilenameMatch'),
      candidate('src/b.ts', 'exactFilenameMatch'),
      candidate('src/pinned.ts', 'manualPin'),
    ]);
    const enrich = { execute: vi.fn().mockImplementation(async (q) => q.candidates.map((c: unknown) => ({ candidate: c, evidence: [], supportScore: 0 }))) };
    const useCase = new PrepareTaskContextUseCase({
      project,
      discoverUseCase: discover,
      enrichUseCase: enrich as unknown as EnrichEntryPointCandidatesUseCase,
      buildContextUseCase: makeMockBuild(),
      fileContentPort: makeMockContentPort(),
      formatter: makeMockFormatter(),
    });

    const result = await useCase.execute({ task: 't', maxCandidates: 2, manualPinnedPaths: ['src/pinned.ts'] });

    expect(result.candidates.map((c) => c.candidate.relativePath)).toEqual(['src/a.ts', 'src/pinned.ts']);
    expect(discover.execute).toHaveBeenCalledWith(expect.objectContaining({ manualPinnedPaths: ['src/pinned.ts'] }));
  });

  const limitedUseCase = (found: ReturnType<typeof makeCandidate>[]) => {
    const discover = vi.fn().mockImplementation(async (q) => ({
      candidates: found.map((c) => c.candidate).slice(0, q.maxCandidates), warnings: [],
    }));
    const enrich = vi.fn().mockImplementation(async (q) =>
      q.candidates.map((c: { relativePath: string }) => found.find((f) => f.candidate.relativePath === c.relativePath)));
    return new PrepareTaskContextUseCase({
      project,
      discoverUseCase: { execute: discover } as unknown as DiscoverEntryPointCandidatesUseCase,
      enrichUseCase: { execute: enrich } as unknown as EnrichEntryPointCandidatesUseCase,
      buildContextUseCase: makeMockBuild(),
      fileContentPort: makeMockContentPort(),
      formatter: makeMockFormatter(),
    });
  };

  it.each([
    ['close scores', [makeCandidate('src/a.ts', 100, 90), makeCandidate('src/b.ts', 98, 90)]],
    ['a clear winner', [makeCandidate('src/a.ts', 100, 90), makeCandidate('src/b.ts', 20, 10)]],
  ])('judges %s the same whatever maxCandidates is', async (_name, found) => {
    const useCase = limitedUseCase(found);
    const full = await useCase.execute({ task: 't' });
    for (const maxCandidates of [1, 3, 10]) {
      const result = await useCase.execute({ task: 't', maxCandidates });
      expect(result.confidence).toEqual(full.confidence);
      expect(result.decision.decision).toBe(full.decision.decision);
      expect(result.candidates).toHaveLength(Math.min(maxCandidates, found.length));
      const shown = result.candidates.map((c) => c.candidate.relativePath);
      expect(shown).toEqual(expect.arrayContaining([...result.decision.autoSelectedEntryPoints]));
    }
  });

  it('asks for a selection when the file it would pack is pushed out by a pinned file', async () => {
    const pinned = makeCandidate('src/pinned.ts', 10, 0);
    pinned.candidate.reasons = ['manualPin'];
    const useCase = limitedUseCase([makeCandidate('src/a.ts', 100, 90), pinned]);
    const result = await useCase.execute({ task: 't', maxCandidates: 1, manualPinnedPaths: ['src/pinned.ts'] });

    expect(result.confidence.level).toBe('high');
    expect(result.candidates.map((c) => c.candidate.relativePath)).toEqual(['src/pinned.ts']);
    expect(result.decision.decision).toBe('MANUAL_SELECTION_REQUIRED');
    expect(result.decision.autoSelectedEntryPoints).toEqual([]);
    expect(result.contextPack).toBeUndefined();
  });
});
