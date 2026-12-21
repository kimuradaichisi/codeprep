import { describe, expect, it, vi } from 'vitest';
import type { ImpactAnalysisResult, RelatedTargetsResult } from '../../src/features/repository-context/application/analysis';
import { MAX_RELATED_FILES, handleFindRelatedFiles, toRelatedFilesRequest, type RelatedFilesDependencies } from './RelatedFilesHandler';

const project = { id: 'p1', name: 'App', rootPath: 'C:/repo/app' };
const candidate = (relativePath: string) => ({ relativePath });

const createDeps = (overrides: Partial<RelatedFilesDependencies> = {}): RelatedFilesDependencies => ({
  listProjects: vi.fn(async () => [project]),
  related: vi.fn(async () => ({ candidates: [candidate('src\\b.ts'), candidate('src/a.ts'), candidate('src/b.ts'), candidate('src/c.ts')] }) as unknown as RelatedTargetsResult),
  impact: vi.fn(async () => ({ impactCandidates: [candidate('src/x.ts')] }) as unknown as ImpactAnalysisResult),
  ...overrides,
});

describe('toRelatedFilesRequest', () => {
  it('accepts the supported kinds and trims the path', () => {
    expect(toRelatedFilesRequest({ path: ' src/a.ts ', kind: 'imports' })).toEqual({ path: 'src/a.ts', kind: 'imports' });
    expect(toRelatedFilesRequest({ path: 'a.ts', kind: 'importedBy' }).kind).toBe('importedBy');
    expect(toRelatedFilesRequest({ path: 'a.ts', kind: 'impact' }).kind).toBe('impact');
  });

  it.each([undefined, null, {}, { path: '', kind: 'imports' }, { path: 'a.ts' }, { path: 'a.ts', kind: 'tests' }, { path: 1, kind: 'imports' }])(
    'rejects malformed input %j',
    value => expect(() => toRelatedFilesRequest(value)).toThrow('Invalid related files request.'),
  );
});

describe('handleFindRelatedFiles', () => {
  it('maps imports to outgoing relations and removes the target and duplicates', async () => {
    const deps = createDeps();
    const result = await handleFindRelatedFiles(deps, 'p1', { path: 'src/a.ts', kind: 'imports' });
    expect(result).toEqual({ paths: ['src/b.ts', 'src/c.ts'] });
    expect(deps.related).toHaveBeenCalledWith('C:/repo/app', {
      targetType: 'file', target: 'src/a.ts', workspace: 'C:/repo/app', limit: MAX_RELATED_FILES, direction: 'outgoing', depth: 1,
    });
  });

  it('maps importedBy to incoming relations', async () => {
    const deps = createDeps();
    await handleFindRelatedFiles(deps, 'p1', { path: 'src/a.ts', kind: 'importedBy' });
    expect(vi.mocked(deps.related).mock.calls[0]?.[1]).toMatchObject({ direction: 'incoming' });
  });

  it('uses the impact analysis for impact', async () => {
    const deps = createDeps();
    await expect(handleFindRelatedFiles(deps, 'p1', { path: 'src/a.ts', kind: 'impact' })).resolves.toEqual({ paths: ['src/x.ts'] });
    expect(deps.related).not.toHaveBeenCalled();
    expect(vi.mocked(deps.impact).mock.calls[0]?.[1]).toMatchObject({ targetType: 'file', target: 'src/a.ts', limit: MAX_RELATED_FILES });
  });

  it('limits the number of returned paths', async () => {
    const many = Array.from({ length: 50 }, (_, i) => candidate(`src/f${i}.ts`));
    const deps = createDeps({ related: vi.fn(async () => ({ candidates: many }) as unknown as RelatedTargetsResult) });
    expect((await handleFindRelatedFiles(deps, 'p1', { path: 'src/a.ts', kind: 'imports' })).paths).toHaveLength(MAX_RELATED_FILES);
  });

  it('rejects missing ids and unknown projects, and passes analysis errors through', async () => {
    await expect(handleFindRelatedFiles(createDeps(), '', { path: 'a.ts', kind: 'imports' })).rejects.toThrow('Project id is required.');
    await expect(handleFindRelatedFiles(createDeps(), 'nope', { path: 'a.ts', kind: 'imports' })).rejects.toThrow('Project was not found.');
    const failing = createDeps({ related: vi.fn(async () => { throw new Error('Target "a.ts" was not found.'); }) });
    await expect(handleFindRelatedFiles(failing, 'p1', { path: 'a.ts', kind: 'imports' })).rejects.toThrow('Target "a.ts" was not found.');
  });
});
