// @vitest-environment jsdom
// QA (claude-qa) independent acceptance tests for Redmine #23.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { DesktopApi } from '../../DesktopApi';
import type { AnalyzedCandidate } from '../../../../src/features/repository-context/application/ports';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SETTINGS = 'codeprep_llm_settings';
const SIZES: Readonly<Record<string, number>> = { 'a.ts': 401, 'b.ts': 10, 'empty.ts': 0, 'late.ts': 999 };
const tokensOf = (...paths: readonly string[]): number => paths.reduce((sum, path) => sum + Math.ceil(SIZES[path] / 4), 0);
const packed = (relativePath: string): AnalyzedCandidate =>
  ({ projectId: 'p1', relativePath, reasons: ['pathAffinity'], excluded: false, score: 1, size: SIZES[relativePath] });
let root: Root | undefined;
let view: HTMLElement;
let api: DesktopApi;

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
const mount = async (): Promise<void> => {
  const base = createMockDesktopApi();
  const pack = await base.buildTaskContext({ projectId: 'p1', task: 't', entryPoints: ['a.ts'] });
  api = {
    ...base,
    listProjects: vi.fn(async () => [{ id: 'p1', name: 'Demo', rootPath: 'C:/demo' }]),
    listProjectFiles: vi.fn(async () => Object.entries(SIZES).map(([relativePath, size]) => ({ relativePath, size }))),
    buildTaskContext: vi.fn(async () => ({ ...pack, content: 'pack', candidates: ['a.ts', 'b.ts', 'empty.ts'].map(packed) })),
  };
  view = document.createElement('div');
  root = createRoot(view);
  await act(async () => { root?.render(<App api={api} />); await flush(); });
};
const click = (label: string): Promise<void> => act(async () => {
  const found = Array.from(view.querySelectorAll('button')).find(b => b.textContent?.trim() === label);
  if (!found) throw new Error(`No button ${label}`);
  found.click();
  await flush();
});
const type = (selector: string, value: string): Promise<void> => act(async () => {
  const input = view.querySelector(selector);
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, value);
  input?.dispatchEvent(new Event('input', { bubbles: true }));
});
const openSettings = (): Promise<void> => act(async () => { view.querySelector<HTMLButtonElement>('[aria-label="Open Settings"]')?.click(); });
const limit = (): string | undefined => view.querySelector<HTMLInputElement>('#token-limit')?.value;
const total = (): number => Number(view.querySelector('.budget-bar')?.getAttribute('aria-valuenow'));
const buildPack = async (): Promise<void> => {
  await click('Task Context');
  await type('textarea[aria-label="Task description"]', 'fix');
  await type('input[aria-label="Selected entry points"]', 'a.ts');
  await click('Build Context Pack');
};

beforeEach(() => localStorage.clear());
afterEach(async () => { await act(async () => root?.unmount()); });

describe('#23-1 Tokens at startup', () => {
  it.each([[undefined, '40000'], ['{"defaultTokenLimit":12345}', '12345'], ['{"defaultTokenLimit":0}', '40000'], ['{"defaultTokenLimit":"9"}', '40000'], ['{broken', '40000']])(
    'with saved settings %s shows %s', async (saved, expected) => {
      if (saved) localStorage.setItem(SETTINGS, saved);
      await mount();
      expect(limit()).toBe(expected);
      expect(view.querySelector('.budget-bar')?.getAttribute('aria-valuemax')).toBe(expected);
    });
  it('is the limit sent when a pack is built', async () => {
    localStorage.setItem(SETTINGS, '{"defaultTokenLimit":12345}');
    await mount(); await buildPack();
    expect(api.buildTaskContext).toHaveBeenCalledWith(expect.objectContaining({ tokenLimit: 12345 }));
  });
});

describe('#23-2 a value changed while working', () => {
  it('survives a pack, a cancelled Settings edit, and saving another setting', async () => {
    await mount(); await type('#token-limit', '7777'); await buildPack();
    await openSettings(); await type('.modal-container input[step="1000"]', '22222'); await click('Cancel');
    await openSettings(); await click('Save Settings');
    expect(limit()).toBe('7777');
  });
});

describe('#23-3 total of the selected files', () => {
  it('counts every packed file, and follows additions and removals', async () => {
    await mount(); await buildPack();
    expect(total()).toBe(tokensOf('a.ts', 'b.ts', 'empty.ts'));
    await type('textarea[aria-label^="Paste"]', 'late.ts'); await click('Add paths');
    expect(total()).toBe(tokensOf('a.ts', 'b.ts', 'empty.ts', 'late.ts'));
    await act(async () => { view.querySelector<HTMLInputElement>('input[aria-label="Include a.ts"]')?.click(); });
    expect(total()).toBe(tokensOf('b.ts', 'empty.ts', 'late.ts'));
  });
});
