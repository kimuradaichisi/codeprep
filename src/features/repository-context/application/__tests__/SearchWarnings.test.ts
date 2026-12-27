import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../domain/Project';
import { evaluateContextConfidence } from '../../domain/discovery/ContextConfidenceEvaluator';
import { resolveAutoPackDecision } from '../../domain/discovery/AutoPackDecision';
import type { AnalysisWarning, RipgrepPort, RipgrepResult } from '../ports';
import { isSearchUnavailable, toPublicWarnings } from '../contract/searchWarnings';
import { RipgrepWarningCollector } from '../search/RipgrepWarningCollector';
import { DiscoverEntryPointCandidatesUseCase } from '../discovery/DiscoverEntryPointCandidatesUseCase';
import {
  AnalyzeImpactUseCase,
  InspectRepositoryTargetUseCase,
  RelatedRepositoryTargetsUseCase,
  type RepositoryAnalysisPorts,
} from '../analysis';

const project: Project = { id: 'p', name: 'P', rootPath: '/ws' };

const warning = (kind: 'missingRg' | 'rgFailure'): AnalysisWarning => ({
  kind,
  projectId: 'p',
  message: kind === 'missingRg' ? 'Ripgrep is not available.' : 'Ripgrep search could not be completed.',
});

const ripgrepReturning = (result: RipgrepResult): RipgrepPort => ({ search: vi.fn().mockResolvedValue(result) });

const files = { list: async () => [{ relativePath: 'src/order.ts', size: 1 }] };

const analysisPorts = (ripgrep: RipgrepPort): RepositoryAnalysisPorts => ({
  project,
  filesPort: files,
  fileContentPort: { canRead: async () => true, read: async () => '' },
  ripgrep,
});

const discovery = (ripgrep: RipgrepPort) =>
  new DiscoverEntryPointCandidatesUseCase({ projects: { getByIds: async () => [project] }, files, ripgrep });

describe('RipgrepWarningCollector', () => {
  it('keeps one warning per kind', async () => {
    const search = vi.fn()
      .mockResolvedValueOnce({ matches: [], warning: warning('missingRg') })
      .mockResolvedValueOnce({ matches: [], warning: warning('missingRg') })
      .mockResolvedValueOnce({ matches: [], warning: warning('rgFailure') })
      .mockResolvedValue({ matches: [] });
    const collector = new RipgrepWarningCollector({ search });
    for (let i = 0; i < 4; i++) await collector.search(project, 'x', 0);
    expect(collector.warnings().map((w) => w.kind)).toEqual(['missingRg', 'rgFailure']);
  });

  it('records a failure and rethrows when the port throws', async () => {
    const collector = new RipgrepWarningCollector({ search: vi.fn().mockRejectedValue(new Error('boom')) });
    await expect(collector.search(project, 'x', 0)).rejects.toThrow('boom');
    expect(collector.warnings().map((w) => w.kind)).toEqual(['rgFailure']);
  });
});

describe('public search warnings', () => {
  it('prefixes stable codes and adds a remedy', () => {
    const [missing, failure] = toPublicWarnings([warning('missingRg'), warning('rgFailure')]);
    expect(missing).toMatch(/^RIPGREP_UNAVAILABLE: .*Install ripgrep/);
    expect(failure).toMatch(/^RIPGREP_FAILED: .*codeprep status/);
  });

  it('treats only a missing ripgrep as unavailable search', () => {
    expect(isSearchUnavailable([warning('rgFailure')])).toBe(false);
    expect(isSearchUnavailable([warning('missingRg')])).toBe(true);
    expect(isSearchUnavailable([])).toBe(false);
  });
});

describe('confidence without text search', () => {
  const strong = [{
    candidate: { projectId: 'p', relativePath: 'src/order.ts', score: 95, reasons: ['exactFilenameMatch' as const], matchedTerms: ['order'] },
    supportScore: 50,
    evidence: [],
  }];

  it('is pinned to the low floor and never auto packs', () => {
    expect(evaluateContextConfidence({ candidates: strong }).level).toBe('high');
    const res = evaluateContextConfidence({ candidates: strong, searchUnavailable: true });
    expect(res).toMatchObject({ level: 'low', score: 10 });
    expect(res.reasons).toContain('searchUnavailable');
    expect(resolveAutoPackDecision(res, strong).decision).toBe('MANUAL_SELECTION_REQUIRED');
  });
});

describe('discovery warnings', () => {
  it('returns warnings and does not leak them into the next execution', async () => {
    const search = vi.fn().mockResolvedValue({ matches: [], warning: warning('missingRg') });
    const useCase = discovery({ search });
    const first = await useCase.execute({ task: 'fix order total', projectIds: ['p'] });
    search.mockResolvedValue({ matches: [] });
    const second = await useCase.execute({ task: 'fix order total', projectIds: ['p'] });
    expect(first.warnings.map((w) => w.kind)).toEqual(['missingRg']);
    expect(second.warnings).toEqual([]);
  });

  it('reports a throwing search instead of hiding it', async () => {
    const res = await discovery({ search: vi.fn().mockRejectedValue(new Error('boom')) })
      .execute({ task: 'fix order total', projectIds: ['p'] });
    expect(res.warnings.map((w) => w.kind)).toEqual(['rgFailure']);
  });
});

describe('analysis warnings', () => {
  const input = { targetType: 'file' as const, target: 'src/order.ts' };
  const run = (ripgrep: RipgrepPort) => {
    const ports = analysisPorts(ripgrep);
    return Promise.all([
      new InspectRepositoryTargetUseCase(ports).execute(input),
      new RelatedRepositoryTargetsUseCase(ports).execute(input),
      new AnalyzeImpactUseCase(ports).execute(input),
    ]);
  };

  it.each(['missingRg', 'rgFailure'] as const)('adds %s to inspect, related and impact', async (kind) => {
    const results = await run(ripgrepReturning({ matches: [], warning: warning(kind) }));
    for (const res of results) expect(res.warnings).toEqual(toPublicWarnings([warning(kind)]));
  });

  it('returns an empty list when search succeeds', async () => {
    const results = await run(ripgrepReturning({ matches: [] }));
    for (const res of results) expect(res.warnings).toEqual([]);
  });

  it.each(['missingRg', 'rgFailure'] as const)('reports SEARCH_UNAVAILABLE for a symbol on %s', async (kind) => {
    const ports = analysisPorts(ripgrepReturning({ matches: [], warning: warning(kind) }));
    const symbol = { targetType: 'symbol' as const, target: 'Order' };
    await expect(new AnalyzeImpactUseCase(ports).execute(symbol)).rejects.toMatchObject({ code: 'SEARCH_UNAVAILABLE' });
  });

  it('keeps TARGET_NOT_FOUND for a symbol when search succeeds', async () => {
    const ports = analysisPorts(ripgrepReturning({ matches: [] }));
    const symbol = { targetType: 'symbol' as const, target: 'Order' };
    await expect(new InspectRepositoryTargetUseCase(ports).execute(symbol)).rejects.toMatchObject({ code: 'TARGET_NOT_FOUND' });
  });
});
