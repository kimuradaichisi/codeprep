// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { OutputPanel } from './OutputPanel';
import type { OutputPanelProps } from '../types';

describe('OutputPanel', () => {
  it('renders Save output button disabled when preview is empty', async () => {
    const props = createDefaultProps({ preview: '' });
    const container = renderPanel(props);
    const saveButton = getButton(container, 'Save output');

    expect(saveButton).not.toBeNull();
    expect(saveButton?.disabled).toBe(true);
    expect(saveButton?.getAttribute('type')).toBe('button');
  });

  it('enables Save output button when preview has content', async () => {
    const props = createDefaultProps({ preview: '# Generated Content' });
    const container = renderPanel(props);
    const saveButton = getButton(container, 'Save output');

    expect(saveButton?.disabled).toBe(false);
  });

  it('calls saveOutput once when Save output button is clicked', async () => {
    const saveOutput = vi.fn().mockResolvedValue(undefined);
    const props = createDefaultProps({ preview: '# Content', saveOutput });
    const container = renderPanel(props);
    const saveButton = getButton(container, 'Save output');

    await act(async () => {
      saveButton?.click();
    });

    expect(saveOutput).toHaveBeenCalledTimes(1);
  });

  it('disables Save output button and displays Saving... when isSaving is true', async () => {
    const props = createDefaultProps({ preview: '# Content', isSaving: true });
    const container = renderPanel(props);
    const savingButton = getButton(container, 'Saving...');

    expect(savingButton).not.toBeNull();
    expect(savingButton?.disabled).toBe(true);
  });

  it('disables the ZIP button when no files are selected', () => {
    const container = renderPanel(createDefaultProps({ selectedFileCount: 0 }));
    expect(getButton(container, 'Save files as ZIP (0)')?.disabled).toBe(true);
  });

  it('calls saveFilesZip when files are selected, even without generated output', async () => {
    const saveFilesZip = vi.fn().mockResolvedValue(undefined);
    const container = renderPanel(createDefaultProps({ preview: '', selectedFileCount: 3, saveFilesZip }));
    const zipButton = getButton(container, 'Save files as ZIP (3)');
    expect(zipButton?.disabled).toBe(false);

    await act(async () => { zipButton?.click(); });

    expect(saveFilesZip).toHaveBeenCalledTimes(1);
  });

  it('disables the ZIP button while saving', () => {
    const container = renderPanel(createDefaultProps({ selectedFileCount: 2, isSaving: true }));
    expect(getButton(container, 'Save files as ZIP (2)')?.disabled).toBe(true);
  });

  it('disables Generate output button and displays Generating... when isGenerating is true', async () => {
    const props = createDefaultProps({ preview: '# Content', isGenerating: true });
    const container = renderPanel(props);
    const generatingButton = getButton(container, 'Generating...');

    expect(generatingButton).not.toBeNull();
    expect(generatingButton?.disabled).toBe(true);
  });

  it.each([0, -5])('does not offer Generate output with the token limit %d and says why', (tokenLimit) => {
    const container = renderPanel(createDefaultProps({ tokenLimit }));

    expect(getButton(container, 'Generate output')?.disabled).toBe(true);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('greater than 0');
  });

  it('offers Generate output again once the limit is valid', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<OutputPanel {...createDefaultProps({ tokenLimit: 0 })} />));
    act(() => root.render(<OutputPanel {...createDefaultProps({ tokenLimit: 500 })} />));

    expect(getButton(container, 'Generate output')?.disabled).toBe(false);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

const renderPanel = (props: OutputPanelProps): HTMLElement => {
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(<OutputPanel {...props} />);
  });
  return container;
};

const getButton = (container: HTMLElement, text: string): HTMLButtonElement | null => {
  const buttons = Array.from(container.querySelectorAll('button'));
  return (buttons.find(b => b.textContent?.trim() === text) as HTMLButtonElement) ?? null;
};

const createDefaultProps = (overrides: Partial<OutputPanelProps> = {}): OutputPanelProps => ({
  packMode: 'full',
  tokenLimit: 50000,
  format: 'markdown',
  preview: '',
  outputNotice: undefined,
  includeDependencies: false,
  includeRelatedDocs: false,
  autoOptimize: false,
  activeTab: 'preview',
  isSaving: false,
  setFormat: vi.fn(),
  setPackMode: vi.fn(),
  setTokenLimit: vi.fn(),
  setIncludeDependencies: vi.fn(),
  setIncludeRelatedDocs: vi.fn(),
  setAutoOptimize: vi.fn(),
  setActiveTab: vi.fn(),
  generateOutput: vi.fn(async () => undefined),
  copyOutput: vi.fn(async () => undefined),
  saveOutput: vi.fn(async () => undefined),
  selectedFileCount: 0,
  saveFilesZip: vi.fn(async () => undefined),
  requestKind: 'none',
  requestText: '',
  setRequestKind: vi.fn(),
  setRequestText: vi.fn(),
  partTokenLimit: 20000,
  setPartTokenLimit: vi.fn(),
  partTokenCounts: [],
  copyPart: vi.fn(async () => undefined),
  includeZipReadme: true,
  setIncludeZipReadme: vi.fn(),
  ...overrides,
});

describe('OutputPanel pack mode options', () => {
  it('does not offer the unimplemented Diff only mode', () => {
    const container = renderPanel(createDefaultProps());
    const values = Array.from(container.querySelectorAll<HTMLOptionElement>('#pack-mode option')).map(option => option.value);
    expect(values).toEqual(['full', 'skeleton', 'directoryTree', 'matchedSnippets']);
  });
});
