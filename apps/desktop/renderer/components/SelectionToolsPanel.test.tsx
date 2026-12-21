// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../DesktopApi';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import { useSelectionTools, type SelectionSource } from '../hooks/useSelectionTools';
import { SelectionToolsPanel } from './SelectionToolsPanel';

const candidate = (relativePath: string) => ({ projectId: 'p1', relativePath, reasons: ['pathAffinity'] as const, excluded: false, score: 0 });

const createSource = (selectedKeys: readonly string[] = []): SelectionSource => ({
  projects: [{ id: 'p1', name: 'app', rootPath: 'C:/app' }],
  projectFiles: [candidate('src/app.ts'), candidate('src/app.test.ts'), candidate('src/other.ts')],
  selectedKeys,
  selectFiles: vi.fn(),
});

const Harness = ({ api, source }: { api: DesktopApi; source: SelectionSource }) => <SelectionToolsPanel {...useSelectionTools(api, source)} />;

const render = async (api: DesktopApi, source: SelectionSource): Promise<HTMLElement> => {
  const container = document.createElement('div');
  await act(async () => { createRoot(container).render(<Harness api={api} source={source} />); });
  return container;
};

const button = (container: HTMLElement, text: string): HTMLButtonElement => {
  const found = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === text);
  if (!found) throw new Error(`Button not found: ${text}`);
  return found;
};

const typeInto = async (element: HTMLTextAreaElement | HTMLInputElement, value: string): Promise<void> => {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('SelectionToolsPanel', () => {
  beforeEach(() => localStorage.clear());

  it('selects files found in pasted text, replacing the selection', async () => {
    const source = createSource();
    const container = await render(createMockDesktopApi(), source);
    expect(button(container, 'Select paths').disabled).toBe(true);

    await typeInto(container.querySelector('textarea') as HTMLTextAreaElement, 'Error at C:\\app\\src\\other.ts:10:2');
    await act(async () => { button(container, 'Select paths').click(); });

    expect(source.selectFiles).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/other.ts' }], 'replace');
    expect(container.textContent).toContain('Selected 1 files from the text.');
  });

  it('selects uncommitted git changes through the API', async () => {
    const listChangedFiles = vi.fn(async () => ({ paths: ['src/app.ts'], comparedTo: 'HEAD' }));
    const source = createSource();
    const container = await render(createMockDesktopApi({ listChangedFiles }), source);

    await act(async () => { button(container, 'Uncommitted').click(); });

    expect(listChangedFiles).toHaveBeenCalledWith('p1', { mode: 'working' });
    expect(source.selectFiles).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/app.ts' }], 'replace');
  });

  it('passes the typed base branch for branch comparison', async () => {
    const listChangedFiles = vi.fn(async () => ({ paths: [], comparedTo: 'develop' }));
    const container = await render(createMockDesktopApi({ listChangedFiles }), createSource());

    await typeInto(container.querySelector('input[aria-label="Base branch"]') as HTMLInputElement, ' develop ');
    await act(async () => { button(container, 'Branch vs base').click(); });

    expect(listChangedFiles).toHaveBeenCalledWith('p1', { mode: 'base', baseRef: 'develop' });
  });

  it('offers tests for the selected files', async () => {
    const source = createSource(['p1:src/app.ts']);
    const container = await render(createMockDesktopApi(), source);

    await act(async () => { button(container, 'Add tests for selected (1)').click(); });

    expect(source.selectFiles).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/app.test.ts' }], 'add');
  });

  it('saves the selection as a named set and loads it back', async () => {
    const source = createSource(['p1:src/app.ts', 'p1:src/gone.ts']);
    const container = await render(createMockDesktopApi(), source);

    await typeInto(container.querySelector('input[aria-label="New set name"]') as HTMLInputElement, 'auth');
    await act(async () => { button(container, 'Save selection').click(); });
    expect(JSON.parse(localStorage.getItem('codeprep:selectionSets') ?? '[]')[0].name).toBe('auth');

    const select = container.querySelector('select[aria-label="Selection set"]') as HTMLSelectElement;
    await act(async () => { select.value = 'auth'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { button(container, 'Load').click(); });

    expect(source.selectFiles).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/app.ts' }], 'replace');
    expect(container.textContent).toContain('Loaded set "auth": 1 files (1 no longer exist).');
  });

  it('refuses to save an empty selection', async () => {
    const container = await render(createMockDesktopApi(), createSource());
    await typeInto(container.querySelector('input[aria-label="New set name"]') as HTMLInputElement, 'empty');
    await act(async () => { button(container, 'Save selection').click(); });
    expect(container.textContent).toContain('Select files before saving a set.');
    expect(localStorage.getItem('codeprep:selectionSets')).toBeNull();
  });

  it('shows the selection breakdown by folder and extension', async () => {
    const source: SelectionSource = {
      ...createSource(['p1:src/app.ts', 'p1:src/other.ts']),
      projectFiles: [{ ...candidate('src/app.ts'), size: 400 }, { ...candidate('src/other.ts'), size: 40 }, { ...candidate('src/app.test.ts'), size: 4000 }],
    };
    const container = await render(createMockDesktopApi(), source);
    expect(container.textContent).toContain('Selected: 2 files, ~110 tokens');
    expect(container.querySelector('table[aria-label="Folder"]')?.textContent).toContain('src/');
    expect(container.querySelector('table[aria-label="Extension"]')?.textContent).toContain('.ts');
  });

  it('says when no files are selected', async () => {
    const container = await render(createMockDesktopApi(), createSource());
    expect(container.textContent).toContain('No files selected.');
  });

  it('keeps the notice visible outside the collapsed panel', async () => {
    const container = await render(createMockDesktopApi(), createSource());
    await typeInto(container.querySelector('textarea') as HTMLTextAreaElement, 'see src/other.ts');
    await act(async () => { button(container, 'Select paths').click(); });
    const notice = Array.from(container.querySelectorAll('*')).find(el => !el.children.length && el.textContent?.startsWith('Selected 1 files from the text.'));
    expect(notice).toBeDefined();
    expect(container.querySelector('details')?.contains(notice as Node)).toBe(false);
  });

  it('adds related files through findRelated and reports the result', async () => {
    const findRelatedFiles = vi.fn(async () => ({ paths: ['src/other.ts'] }));
    const source = createSource(['p1:src/app.ts']);
    let tools: ReturnType<typeof useSelectionTools> | undefined;
    const Probe = () => { tools = useSelectionTools(createMockDesktopApi({ findRelatedFiles }), source); return <SelectionToolsPanel {...tools} />; };
    const container = document.createElement('div');
    await act(async () => { createRoot(container).render(<Probe />); });

    await act(async () => { await tools?.findRelated('p1', 'src/app.ts', 'imports'); });

    expect(findRelatedFiles).toHaveBeenCalledWith('p1', { path: 'src/app.ts', kind: 'imports' });
    expect(source.selectFiles).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/other.ts' }], 'add');
    expect(container.textContent).toContain('Added 1 imported files for src/app.ts.');
  });
});
