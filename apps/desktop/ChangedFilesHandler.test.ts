import { describe, expect, it, vi } from 'vitest';
import { handleListChangedFiles, toChangedFilesRequest, type ChangedFilesDependencies } from './ChangedFilesHandler';

const project = { id: 'p1', name: 'App', rootPath: 'C:/repo/app' };

const createDeps = (listChanged: ChangedFilesDependencies['listChanged'] = vi.fn(async () => ({ paths: ['a.ts'], comparedTo: 'HEAD' }))): ChangedFilesDependencies => ({
  listProjects: vi.fn(async () => [project]),
  listChanged,
});

describe('toChangedFilesRequest', () => {
  it('accepts working and base modes and trims the base ref', () => {
    expect(toChangedFilesRequest({ mode: 'working' })).toEqual({ mode: 'working' });
    expect(toChangedFilesRequest({ mode: 'base', baseRef: '  develop ' })).toEqual({ mode: 'base', baseRef: 'develop' });
    expect(toChangedFilesRequest({ mode: 'base', baseRef: '   ' })).toEqual({ mode: 'base' });
  });

  it.each([undefined, null, {}, { mode: 'all' }, 'working'])('rejects malformed input %j', value => {
    expect(() => toChangedFilesRequest(value)).toThrow('Invalid changed files request.');
  });
});

describe('handleListChangedFiles', () => {
  it('runs the reader in the project root', async () => {
    const deps = createDeps();
    await expect(handleListChangedFiles(deps, 'p1', { mode: 'working' })).resolves.toEqual({ paths: ['a.ts'], comparedTo: 'HEAD' });
    expect(deps.listChanged).toHaveBeenCalledWith('C:/repo/app', { mode: 'working' });
  });

  it('rejects unknown projects and missing ids', async () => {
    await expect(handleListChangedFiles(createDeps(), 'nope', { mode: 'working' })).rejects.toThrow('Project was not found.');
    await expect(handleListChangedFiles(createDeps(), '', { mode: 'working' })).rejects.toThrow('Project id is required.');
  });

  it('passes reader errors through as plain messages', async () => {
    const deps = createDeps(vi.fn(async () => { throw new Error('This project is not a git repository.'); }));
    await expect(handleListChangedFiles(deps, 'p1', { mode: 'working' })).rejects.toThrow('This project is not a git repository.');
  });
});
