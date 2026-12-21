// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useDesktopWorkspace } from './useDesktopWorkspace';
import type { DesktopWorkspace } from '../types';
import type { DesktopApi } from '../../DesktopApi';

const projects = [{ id: 'p1', name: 'Demo', rootPath: 'C:/demo' }];
const candidates = [{ projectId: 'p1', relativePath: 'src/app.ts', reasons: ['rgMatch'] as const, excluded: false, score: 35 }];

describe('useDesktopWorkspace', () => {
  it('exposes name sorting and the shared token limit on the initial workspace', async () => {
    const { result } = await renderWorkspace();
    expect(result.current?.sortKey).toBe('name');
    expect(result.current?.treePanel.sortKey).toBe('name');
    expect(result.current?.treePanel.tokenLimit).toBe(result.current?.tokenLimit);
  });

  it('updates workspace and tree panel sorting and orders files by descending size', async () => {
    const listProjectFiles = vi.fn().mockResolvedValue([
      { relativePath: 'small.ts', size: 10 },
      { relativePath: 'large.ts', size: 100 },
    ]);
    const { result } = await renderWorkspace({ listProjectFiles });

    await act(async () => { result.current?.treePanel.setSortKey('size'); });

    expect(result.current?.sortKey).toBe('size');
    expect(result.current?.treePanel.sortKey).toBe('size');
    expect(result.current?.tree[0]?.children.map(node => node.name)).toEqual(['large.ts', 'small.ts']);
  });

  it('does not invoke addProject for a blank path', async () => {
    const { api, result } = await renderWorkspace();
    await act(async () => { await result.current?.addProject('   '); });
    expect(api.addProject).not.toHaveBeenCalled();
    expect(result.current?.projectNotice).toMatch(/path/i);
  });

  it('does not analyze a blank query', async () => {
    const { api, result } = await renderWorkspace();
    await act(async () => { await result.current?.analyze(''); });
    expect(api.analyzeProjects).not.toHaveBeenCalled();
    expect(result.current?.searchNotice).toMatch(/query/i);
  });

  it('adds a selected project folder and trims its path', async () => {
    const { api, result } = await renderWorkspace({ chooseProjectFolder: vi.fn(async () => ' C:/new ') });
    await act(async () => { await result.current?.chooseProjectFolder(); });
    expect(api.addProject).toHaveBeenCalledWith('C:/new');
    expect(result.current?.projects).toEqual(projects);
  });

  it('keeps candidates after a failed analysis', async () => {
    const analyzeProjects = vi.fn()
      .mockResolvedValueOnce({ candidates, warnings: [] })
      .mockRejectedValueOnce(new Error('Bridge unavailable'));
    const { result } = await renderWorkspace({ analyzeProjects });
    await act(async () => { await result.current?.analyze('auth'); });
    await act(async () => { await result.current?.analyze('auth'); });
    expect(result.current?.candidates).toEqual(candidates);
    expect(result.current?.searchNotice).toBe('Bridge unavailable');
  });

  it('does not generate output without selected candidates', async () => {
    const { api, result } = await renderWorkspace();
    await act(async () => { await result.current?.generateOutput(); });
    expect(api.generateOutput).not.toHaveBeenCalled();
    expect(result.current?.outputNotice).toMatch(/select/i);
  });

  it('does not copy blank output', async () => {
    const { api, result } = await renderWorkspace();
    await act(async () => { await result.current?.copyOutput(); });
    expect(api.copyOutput).not.toHaveBeenCalled();
    expect(result.current?.outputNotice).toMatch(/generate/i);
  });

  it('selects tree descendants with the candidate-tree helper', async () => {
    const { result } = await renderWorkspace();
    await act(async () => { await result.current?.analyze('auth'); });
    const root = result.current?.tree[0];
    if (!root) throw new Error('Expected a candidate tree root.');
    await act(async () => { result.current?.toggleTreeNode(root, root.id); });
    expect(result.current?.selectedKeys).toEqual([]);
  });

  it('updates includeDependencies and passes it to generateOutput', async () => {
    const { api, result } = await renderWorkspace();
    expect(result.current?.includeDependencies).toBe(false);
    await act(async () => { result.current?.setIncludeDependencies(true); });
    expect(result.current?.includeDependencies).toBe(true);
    await act(async () => { await result.current?.analyze('auth'); });
    await act(async () => { await result.current?.generateOutput(); });
    expect(api.generateOutput).toHaveBeenCalledWith(expect.objectContaining({
      includeDependencies: true
    }));
  });

  it('performs selectAll and clearAll selection management', async () => {
    const { result } = await renderWorkspace();
    await act(async () => { await result.current?.analyze('auth'); });
    await act(async () => { result.current?.treePanel.selectAll(); });
    expect(result.current?.selectedKeys).toEqual(['p1:src/app.ts']);
    await act(async () => { result.current?.treePanel.clearAll(); });
    expect(result.current?.selectedKeys).toEqual([]);
  });

  it('manages activePreviewFile state via viewFile and closeFile', async () => {
    const { result } = await renderWorkspace();
    expect(result.current?.activePreviewFile).toBeUndefined();
    await act(async () => { result.current?.viewFile('p1', 'src/app.ts'); });
    expect(result.current?.activePreviewFile).toEqual({ projectId: 'p1', relativePath: 'src/app.ts' });
    await act(async () => { result.current?.closeFile(); });
    expect(result.current?.activePreviewFile).toBeUndefined();
  });

  it('clears query and restores all candidates on clearSearch', async () => {
    const listProjectFiles = vi.fn().mockResolvedValue([{ relativePath: 'src/app.ts', size: 100 }]);
    const analyzeProjects = vi.fn().mockResolvedValue({ candidates: [{ projectId: 'p1', relativePath: 'src/app.ts', reasons: ['rgMatch'] as const, excluded: false, score: 35 }], warnings: [] });
    const { result } = await renderWorkspace({ listProjectFiles, analyzeProjects });
    await act(async () => { result.current?.setQuery('auth'); await result.current?.analyze('auth'); });
    expect(result.current?.query).toBe('auth');
    await act(async () => { await result.current?.searchPanel.clearSearch(); });
    expect(result.current?.query).toBe('');
  });

  it('applies scenario presets and updates parameters accordingly', async () => {
    const { result } = await renderWorkspace();
    expect(result.current?.presetKind).toBe('custom');
    await act(async () => { result.current?.searchPanel.setPresetKind('initialShare'); });
    expect(result.current?.presetKind).toBe('initialShare');
    expect(result.current?.packMode).toBe('skeleton');
    expect(result.current?.autoOptimize).toBe(true);
    await act(async () => { result.current?.searchPanel.setPresetKind('debugFix'); });
    expect(result.current?.presetKind).toBe('debugFix');
    expect(result.current?.recipeKind).toBe('gitDiff');
  });

  it('toggles projects drawer visibility state', async () => {
    const { result } = await renderWorkspace();
    expect(result.current?.isProjectsOpen).toBe(false);
    await act(async () => { result.current?.toggleProjects(); });
    expect(result.current?.isProjectsOpen).toBe(true);
  });

  it('manages favorites state and filters candidates', async () => {
    const { result } = await renderWorkspace();
    expect(result.current?.favorites.length).toBe(0);
    await act(async () => { result.current?.toggleFavorite('p1', 'src/app.ts'); });
    expect(result.current?.favorites).toContain('p1:src/app.ts');
    await act(async () => { result.current?.treePanel.setFavoritesOnly(true); });
    expect(result.current?.favoritesOnly).toBe(true);
  });

  it('normalizes Windows-style favorite keys loaded from localStorage', async () => {
    localStorage.setItem('codeprep:favorites', JSON.stringify(['p1:src\\auth.ts']));
    const { result } = await renderWorkspace();

    expect(result.current?.favorites).toEqual(['p1:src/auth.ts']);
    expect(JSON.parse(localStorage.getItem('codeprep:favorites') ?? '[]')).toEqual(['p1:src/auth.ts']);
    localStorage.clear();
  });

  it('triggers discoverFiles and suggests related documents when selecting markdown file with includeRelatedDocs enabled', async () => {
    const mockDiscover = vi.fn().mockResolvedValue({
      candidates: [{ projectId: 'p1', relativePath: 'docs/related.md', reasons: ['docgraph'], score: 0.9 }],
      warnings: []
    });
    const { result } = await renderWorkspace({
      discoverFiles: mockDiscover,
    });

    // includeRelatedDocsをONにする
    await act(async () => {
      result.current?.setIncludeRelatedDocs(true);
    });

    // markdown ファイルのキーを追加してトグル
    const mdNode = {
      id: 'p1:docs/design.md',
      kind: 'file' as const,
      name: 'design.md',
      candidateKey: 'p1:docs/design.md',
      children: [],
      reasons: [],
    };

    await act(async () => {
      result.current?.toggleTreeNode(mdNode, mdNode.id);
    });

    expect(mockDiscover).toHaveBeenCalledWith({
      projectIds: ['p1'],
      recipe: { kind: 'docGraph', path: 'docs/design.md' }
    });

    // 関連ドキュメントが candidates にマージされ、かつ selectedKeys に入ってチェック状態になること
    expect(result.current?.selectedKeys).toContain('p1:docs/related.md');
    const relatedCandidate = result.current?.candidates.find(c => c.relativePath === 'docs/related.md');
    expect(relatedCandidate).toBeDefined();
    expect(relatedCandidate?.reasons).toContain('docgraph');
    expect(relatedCandidate?.score).toBe(0.9);
  });

  it('triggers discoverFiles for already selected markdown files when includeRelatedDocs is toggled ON', async () => {
    const mockDiscover = vi.fn().mockResolvedValue({
      candidates: [{ projectId: 'p1', relativePath: 'docs/related.md', reasons: ['docgraph'], score: 0.8 }],
      warnings: []
    });
    const { result } = await renderWorkspace({
      discoverFiles: mockDiscover,
    });

    // markdownを選択状態にする (最初は includeRelatedDocs は false)
    const mdNode = {
      id: 'p1:docs/design.md',
      kind: 'file' as const,
      name: 'design.md',
      candidateKey: 'p1:docs/design.md',
      children: [],
      reasons: [],
    };

    await act(async () => {
      result.current?.toggleTreeNode(mdNode, mdNode.id);
    });

    // includeRelatedDocs が false の時は discoverFiles は呼ばれていないはず
    expect(mockDiscover).not.toHaveBeenCalled();

    // includeRelatedDocsをONにトグルする。これにより、すでに選択されている docs/design.md に対する discoverFiles が走るはず
    await act(async () => {
      result.current?.setIncludeRelatedDocs(true);
    });

    expect(mockDiscover).toHaveBeenCalledWith({
      projectIds: ['p1'],
      recipe: { kind: 'docGraph', path: 'docs/design.md' }
    });
    expect(result.current?.selectedKeys).toContain('p1:docs/related.md');
  });

  describe('saveOutput', () => {
    it('shows notice and does not call saveOutput API when preview is empty', async () => {
      const { api, result } = await renderWorkspace();
      await act(async () => { await result.current?.saveOutput(); });
      expect(api.saveOutput).not.toHaveBeenCalled();
      expect(result.current?.outputNotice).toMatch(/generate/i);
    });

    it('invokes saveOutput with current preview and format, updates outputNotice on success', async () => {
      const saveOutput = vi.fn().mockResolvedValue({ status: 'saved', filePath: 'C:/saved-path.md' });
      const { result } = await renderWorkspace({ saveOutput });

      await act(async () => { await result.current?.analyze('auth'); });
      await act(async () => { await result.current?.generateOutput(); });
      await act(async () => { await result.current?.saveOutput(); });

      expect(saveOutput).toHaveBeenCalledWith({ content: 'context', format: 'markdown' });
      expect(result.current?.outputNotice).toBe('Output saved: C:/saved-path.md');
      expect(result.current?.isSaving).toBe(false);
    });

    it('does not change notice on cancel and restores isSaving state', async () => {
      const saveOutput = vi.fn().mockResolvedValue({ status: 'cancelled' });
      const { result } = await renderWorkspace({ saveOutput });

      await act(async () => { await result.current?.analyze('auth'); });
      await act(async () => { await result.current?.generateOutput(); });
      const noticeBefore = result.current?.outputNotice;

      await act(async () => { await result.current?.saveOutput(); });

      expect(result.current?.outputNotice).toBe(noticeBefore);
      expect(result.current?.isSaving).toBe(false);
    });

    it('displays error notice and resets isSaving on save failure', async () => {
      const saveOutput = vi.fn().mockRejectedValue(new Error('Unable to save the generated output.'));
      const { result } = await renderWorkspace({ saveOutput });

      await act(async () => { await result.current?.analyze('auth'); });
      await act(async () => { await result.current?.generateOutput(); });

      await act(async () => { await result.current?.saveOutput(); });

      expect(result.current?.outputNotice).toBe('Unable to save the generated output.');
      expect(result.current?.isSaving).toBe(false);
    });
  });

  describe('saveFilesZip', () => {
    it('shows notice and does not call the API when no files are selected', async () => {
      const { api, result } = await renderWorkspace();
      expect(result.current?.selectedKeys).toEqual([]);
      await act(async () => { await result.current?.saveFilesZip(); });
      expect(api.saveFilesZip).not.toHaveBeenCalled();
      expect(result.current?.outputNotice).toBe('Select at least one file.');
    });

    it('sends the selected files and reports saved and skipped files', async () => {
      const saveFilesZip = vi.fn().mockResolvedValue({ status: 'saved', filePath: 'C:/files.zip', fileCount: 1, skippedPaths: ['gone.ts'] });
      const { result } = await renderWorkspace({ saveFilesZip });
      await act(async () => { await result.current?.analyze('auth'); });
      const selected = result.current?.selectedKeys ?? [];
      expect(result.current?.outputPanel.selectedFileCount).toBe(selected.length);

      await act(async () => { await result.current?.saveFilesZip(); });

      const request = saveFilesZip.mock.calls[0]?.[0] as { files: readonly { projectId: string; relativePath: string }[] };
      expect(request.files.map(f => `${f.projectId}:${f.relativePath}`)).toEqual(selected);
      expect(result.current?.outputNotice).toBe('ZIP saved (1 files): C:/files.zip\nSkipped (unreadable): gone.ts');
      expect(result.current?.isSaving).toBe(false);
    });

    it('shows the error and resets isSaving when saving fails', async () => {
      const saveFilesZip = vi.fn().mockRejectedValue(new Error('None of the selected files could be read.'));
      const { result } = await renderWorkspace({ saveFilesZip });
      await act(async () => { await result.current?.analyze('auth'); });
      await act(async () => { await result.current?.saveFilesZip(); });
      expect(result.current?.outputNotice).toBe('None of the selected files could be read.');
      expect(result.current?.isSaving).toBe(false);
    });
  });

  describe('isAnalyzing and isGenerating', () => {
    it('manages isAnalyzing state during analyze call', async () => {
      let resolveAnalyze: (val: unknown) => void = () => {};
      const analyzePromise = new Promise(resolve => { resolveAnalyze = resolve; });
      const analyzeProjects = vi.fn(async () => {
        await analyzePromise;
        return { candidates, warnings: [] };
      });
      const { result } = await renderWorkspace({ analyzeProjects });

      expect(result.current?.isAnalyzing).toBe(false);
      let action: Promise<void> | undefined;
      act(() => {
        action = result.current?.analyze('auth');
      });
      await act(async () => { await flush(); });
      expect(result.current?.isAnalyzing).toBe(true);

      resolveAnalyze(undefined);
      await act(async () => { await action; });
      expect(result.current?.isAnalyzing).toBe(false);
    });

    it('manages isGenerating state during generateOutput call', async () => {
      let resolveGenerate: (val: unknown) => void = () => {};
      const generatePromise = new Promise(resolve => { resolveGenerate = resolve; });
      const generateOutput = vi.fn(async () => {
        await generatePromise;
        return { preview: 'result' };
      });
      const { result } = await renderWorkspace({ generateOutput });

      await act(async () => { await result.current?.analyze('auth'); });
      expect(result.current?.isGenerating).toBe(false);

      let genAction: Promise<void> | undefined;
      act(() => {
        genAction = result.current?.generateOutput();
      });
      await act(async () => { await flush(); });
      expect(result.current?.isGenerating).toBe(true);

      resolveGenerate(undefined);
      await act(async () => { await genAction; });
      expect(result.current?.isGenerating).toBe(false);
    });

    it('cancels project scan when cancelScan is triggered', async () => {
      const cancelScanProjectFiles = vi.fn().mockResolvedValue(undefined);
      const { result } = await renderWorkspace({ cancelScanProjectFiles });

      await act(async () => {
        result.current?.projectPanel.cancelScan?.();
      });

      expect(cancelScanProjectFiles).toHaveBeenCalled();
      expect(result.current?.projectPanel.isScanning).toBe(false);
      expect(result.current?.projectPanel.projectNotice).toContain('走査を中止しました');
    });
  });
});
const renderWorkspace = async (overrides: Partial<DesktopApi> = {}) => {
  const result: { current?: DesktopWorkspace } = {};
  const api = createApi(overrides);
  const root = createRoot(document.createElement('div'));
  const Probe = () => { result.current = useDesktopWorkspace(api); return null; };
  await act(async () => { root.render(<Probe />); await flush(); });
  return { api, result };
};
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';

const createApi = (overrides: Partial<DesktopApi>): DesktopApi =>
  createMockDesktopApi({
    addProject: vi.fn(async () => projects),
    analyzeProjects: vi.fn(async () => ({ candidates, warnings: [] })),
    discoverFiles: vi.fn(async () => ({ candidates, warnings: [] })),
    generateOutput: vi.fn(async () => ({ preview: 'context' })),
    saveOutput: vi.fn(async () => ({ status: 'saved' as const, filePath: 'C:/output.md' })),
    listProjects: vi.fn(async () => projects),
    readFileContent: vi.fn(async () => 'file content'),
    ...overrides,
  });
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

