import { describe, expect, it, vi } from 'vitest';
import { createDesktopApi, createSafeIpcInvoker } from './IpcAllowlist';

describe('IPC allowlist', () => {
  it('exposes the supported desktop methods', () => {
    const api = createDesktopApi(createSafeIpcInvoker(async () => []));

    expect(Object.keys(api).sort()).toEqual([
      'addProject', 'analyzeProjects', 'buildTaskContext', 'cancelScanProjectFiles', 'chooseProjectFolder', 'copyOutput', 'discoverEntryPointCandidates', 'discoverFiles', 'findRelatedFiles',
      'generateOutput', 'getRepositoryIndexStatus', 'getScanProgress', 'listChangedFiles', 'listProjectFiles', 'listProjects', 'readFileContent', 'refreshRepositoryIndex', 'removeProject', 'saveFilesZip', 'saveOutput', 'scanFilesForSecrets',
    ]);
  });

  it('invokes findRelatedFiles through the safe channel with project id and request', async () => {
    const invoke = vi.fn(async () => ({ paths: ['src/b.ts'] }));
    const api = createDesktopApi(createSafeIpcInvoker(invoke));

    await expect(api.findRelatedFiles('p1', { path: 'src/a.ts', kind: 'imports' })).resolves.toEqual({ paths: ['src/b.ts'] });
    expect(invoke).toHaveBeenCalledWith('findRelatedFiles', 'p1', { path: 'src/a.ts', kind: 'imports' });
  });

  it('invokes scanFilesForSecrets through the safe channel with request', async () => {
    const invoke = vi.fn(async () => ({ findings: [] }));
    const api = createDesktopApi(createSafeIpcInvoker(invoke));
    const req = { files: [{ projectId: 'p1', relativePath: '.env' }] };

    await expect(api.scanFilesForSecrets(req)).resolves.toEqual({ findings: [] });
    expect(invoke).toHaveBeenCalledWith('scanFilesForSecrets', req);
  });

  it('invokes listChangedFiles through the safe channel with project id and request', async () => {
    const invoke = vi.fn(async () => ({ paths: ['a.ts'], comparedTo: 'HEAD' }));
    const api = createDesktopApi(createSafeIpcInvoker(invoke));

    await expect(api.listChangedFiles('p1', { mode: 'working' })).resolves.toEqual({ paths: ['a.ts'], comparedTo: 'HEAD' });
    expect(invoke).toHaveBeenCalledWith('listChangedFiles', 'p1', { mode: 'working' });
  });

  it('invokes saveFilesZip through the safe channel with request', async () => {
    const saved = { status: 'saved', filePath: 'C:/files.zip', fileCount: 1, skippedPaths: [] };
    const invoke = vi.fn(async () => saved);
    const api = createDesktopApi(createSafeIpcInvoker(invoke));
    const req = { files: [{ projectId: 'p1', relativePath: 'src/a.ts' }] };

    await expect(api.saveFilesZip(req)).resolves.toEqual(saved);
    expect(invoke).toHaveBeenCalledWith('saveFilesZip', req);
  });

  it('invokes buildTaskContext through the safe channel with request', async () => {
    const expected = { manifest: {}, markdown: '', content: '', resolvedStrategy: 'standard', candidates: [], warnings: [] };
    const invoke = vi.fn(async () => expected);
    const api = createDesktopApi(createSafeIpcInvoker(invoke));
    const req = { projectId: 'p1', task: 'Task 1', entryPoints: ['src/a.ts'] };
    await expect(api.buildTaskContext(req)).resolves.toEqual(expected);
    expect(invoke).toHaveBeenCalledWith('buildTaskContext', req);
  });

  it('invokes chooseProjectFolder through the safe channel', async () => {
    const invoke = vi.fn(async () => 'C:/project');
    const api = createDesktopApi(createSafeIpcInvoker(invoke));

    await expect(api.chooseProjectFolder()).resolves.toBe('C:/project');
    expect(invoke).toHaveBeenCalledWith('chooseProjectFolder');
  });

  it('invokes saveOutput through the safe channel with request', async () => {
    const invoke = vi.fn(async () => ({ status: 'saved', filePath: 'C:/file.md' }));
    const api = createDesktopApi(createSafeIpcInvoker(invoke));

    const req = { content: '# Hi', format: 'markdown' as const };
    await expect(api.saveOutput(req)).resolves.toEqual({ status: 'saved', filePath: 'C:/file.md' });
    expect(invoke).toHaveBeenCalledWith('saveOutput', req);
  });

  it('rejects an unknown channel before invoking Electron', async () => {
    const invoke = vi.fn(async () => undefined);
    const safeInvoke = createSafeIpcInvoker(invoke);

    await expect(safeInvoke('deleteEverything')).rejects.toThrow('Unsupported IPC channel.');
    expect(invoke).not.toHaveBeenCalled();
  });
});

