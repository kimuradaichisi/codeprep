import { describe, expect, it, vi } from 'vitest';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import { addRelatedFiles, resolveKnownPaths } from './relatedFilesActions';

const projectFiles = ['src/app.ts', 'src/app.test.ts', 'src/util.ts', 'src/other.ts'].map(relativePath => ({ projectId: 'p1', relativePath }));
const target = { projectId: 'p1', relativePath: 'src/app.ts' };

const run = async (api = createMockDesktopApi(), kind: Parameters<typeof addRelatedFiles>[2] = 'imports', selectedKeys: readonly string[] = []) => {
  const select = vi.fn();
  const notice = await addRelatedFiles(api, target, kind, { projectFiles, selectedKeys, select });
  return { select, notice };
};

describe('addRelatedFiles', () => {
  it('adds related files that exist in the project and reports the count', async () => {
    const findRelatedFiles = vi.fn(async () => ({ paths: ['src/util.ts', 'node_modules/x.js'] }));
    const { select, notice } = await run(createMockDesktopApi({ findRelatedFiles }));
    expect(findRelatedFiles).toHaveBeenCalledWith('p1', { path: 'src/app.ts', kind: 'imports' });
    expect(select).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/util.ts' }]);
    expect(notice).toBe('Added 1 imported files for src/app.ts.');
  });

  it('resolves extensionless import specifiers to project files', async () => {
    const findRelatedFiles = vi.fn(async () => ({ paths: ['src/util'] }));
    const { select, notice } = await run(createMockDesktopApi({ findRelatedFiles }));
    expect(select).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/util.ts' }]);
    expect(notice).toBe('Added 1 imported files for src/app.ts.');
  });

  it('says so when everything found is already selected', async () => {
    const findRelatedFiles = vi.fn(async () => ({ paths: ['src/util.ts'] }));
    const { select, notice } = await run(createMockDesktopApi({ findRelatedFiles }), 'imports', ['p1:src/util.ts']);
    expect(select).not.toHaveBeenCalled();
    expect(notice).toBe('All 1 imported files for src/app.ts are already selected.');
  });

  it('tells the user when ambiguous import paths were skipped', async () => {
    const files = [...projectFiles, { projectId: 'p1', relativePath: 'src/dup.ts' }, { projectId: 'p1', relativePath: 'src/dup.tsx' }];
    const findRelatedFiles = vi.fn(async () => ({ paths: ['src/dup', 'src/util.ts'] }));
    const select = vi.fn();
    const notice = await addRelatedFiles(createMockDesktopApi({ findRelatedFiles }), target, 'imports', { projectFiles: files, selectedKeys: [], select });
    expect(select).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/util.ts' }]);
    expect(notice).toBe('Added 1 imported files for src/app.ts. 1 ambiguous paths were skipped.');
  });

  it('does not re-add files that are already selected', async () => {
    const findRelatedFiles = vi.fn(async () => ({ paths: ['src/util.ts', 'src/other.ts'] }));
    const { select, notice } = await run(createMockDesktopApi({ findRelatedFiles }), 'importedBy', ['p1:src/util.ts']);
    expect(select).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/other.ts' }]);
    expect(notice).toBe('Added 1 importing files for src/app.ts (1 already selected).');
  });

  it('reports when nothing is found without changing the selection', async () => {
    const { select, notice } = await run(createMockDesktopApi(), 'impact');
    expect(select).not.toHaveBeenCalled();
    expect(notice).toBe('No impacted files found for src/app.ts.');
  });

  it('finds tests locally without calling the API', async () => {
    const api = createMockDesktopApi();
    const { select, notice } = await run(api, 'tests');
    expect(api.findRelatedFiles).not.toHaveBeenCalled();
    expect(select).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/app.test.ts' }]);
    expect(notice).toBe('Added 1 test files for src/app.ts.');
  });

  it('returns the error message when analysis fails', async () => {
    const findRelatedFiles = vi.fn(async () => { throw new Error('Target not found'); });
    const { select, notice } = await run(createMockDesktopApi({ findRelatedFiles }));
    expect(select).not.toHaveBeenCalled();
    expect(notice).toBe('Target not found');
  });
});

describe('resolveKnownPaths', () => {
  const known = ['src/b.ts', 'src/util/index.ts', 'src/dup.ts', 'src/dup.tsx', 'src/c.ts'];

  it('keeps exact paths and resolves extensionless specifiers and directory indexes', () => {
    expect(resolveKnownPaths(['src/c.ts', 'src/b', 'src/util'], known)).toEqual({ paths: ['src/c.ts', 'src/b.ts', 'src/util/index.ts'], ambiguous: 0 });
  });

  it('drops unknown paths and ambiguous stems, and removes duplicates', () => {
    expect(resolveKnownPaths(['node_modules/x', 'src/dup', 'src/b', 'src/b.ts'], known)).toEqual({ paths: ['src/b.ts'], ambiguous: 1 });
  });
});
