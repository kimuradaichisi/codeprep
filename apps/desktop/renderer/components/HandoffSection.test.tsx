// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { OutputPanelProps } from '../types';
import { HandoffSection } from './HandoffSection';

const props = (overrides: Partial<OutputPanelProps> = {}): OutputPanelProps => ({
  packMode: 'full', tokenLimit: 50000, format: 'markdown', preview: '', outputNotice: undefined,
  includeDependencies: false, includeRelatedDocs: false, autoOptimize: false, activeTab: 'preview', isSaving: false,
  setFormat: vi.fn(), setPackMode: vi.fn(), setTokenLimit: vi.fn(), setIncludeDependencies: vi.fn(), setIncludeRelatedDocs: vi.fn(),
  setAutoOptimize: vi.fn(), setActiveTab: vi.fn(), generateOutput: vi.fn(), copyOutput: vi.fn(), saveOutput: vi.fn(),
  selectedFileCount: 0, saveFilesZip: vi.fn(),
  requestKind: 'none', requestText: '', setRequestKind: vi.fn(), setRequestText: vi.fn(),
  partTokenLimit: 20000, setPartTokenLimit: vi.fn(), partTokenCounts: [], copyPart: vi.fn(async () => undefined),
  includeZipReadme: true, setIncludeZipReadme: vi.fn(),
  ...overrides,
});

const render = async (p: OutputPanelProps): Promise<HTMLElement> => {
  const container = document.createElement('div');
  await act(async () => { createRoot(container).render(<HandoffSection {...p} />); });
  return container;
};

describe('HandoffSection', () => {
  it('changes the request template', async () => {
    const setRequestKind = vi.fn();
    const container = await render(props({ setRequestKind }));
    const select = container.querySelector('select[aria-label="Request template"]') as HTMLSelectElement;
    await act(async () => { select.value = 'bug'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(setRequestKind).toHaveBeenCalledWith('bug');
  });

  it('shows one copy button per part when the output is split', async () => {
    const copyPart = vi.fn(async () => undefined);
    const container = await render(props({ partTokenCounts: [1500, 800], copyPart }));
    const buttons = Array.from(container.querySelectorAll('button')).map(b => b.textContent);
    expect(buttons).toEqual(['Copy part 1/2 (~1.5k)', 'Copy part 2/2 (~800)']);
    await act(async () => { (container.querySelectorAll('button')[1] as HTMLButtonElement).click(); });
    expect(copyPart).toHaveBeenCalledWith(1);
  });

  it('says when the output fits in one part', async () => {
    const container = await render(props({ partTokenCounts: [1200] }));
    expect(container.textContent).toContain('Fits in one part (~1.2k)');
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('toggles the ZIP README option', async () => {
    const setIncludeZipReadme = vi.fn();
    const container = await render(props({ setIncludeZipReadme }));
    await act(async () => { (container.querySelector('input[type="checkbox"]') as HTMLInputElement).click(); });
    expect(setIncludeZipReadme).toHaveBeenCalledWith(false);
  });
});
