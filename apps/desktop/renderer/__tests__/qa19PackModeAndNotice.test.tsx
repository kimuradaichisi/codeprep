// @vitest-environment jsdom
// QA (claude-qa) independent acceptance tests for Redmine #19.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { DesktopApi } from '../../DesktopApi';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import { loadLlmSettings } from '../model/llmSettings';
import { toBuildInput } from '../../DesktopRequestParser';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SETTINGS = 'codeprep_llm_settings';
const GIT = 'changed files (compared to HEAD)';
const files = ['a.ts', 'b.ts', 'c.ts'].map(relativePath => ({ relativePath, size: 40 }));
let root: Root | undefined;
let view: HTMLElement;

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
const mount = async (overrides: Partial<DesktopApi> = {}): Promise<void> => {
  const api = createMockDesktopApi({
    listProjects: vi.fn(async () => [{ id: 'p1', name: 'Demo', rootPath: 'C:/demo' }]),
    listProjectFiles: vi.fn(async () => files),
    listChangedFiles: vi.fn(async () => ({ paths: ['a.ts', 'b.ts'], comparedTo: 'HEAD' })),
    analyzeProjects: vi.fn(async () => ({ candidates: [{ projectId: 'p1', relativePath: 'c.ts', reasons: ['rgMatch'] as const, excluded: false, score: 1 }], warnings: [] })),
    ...overrides,
  });
  view = document.createElement('div');
  root = createRoot(view);
  await act(async () => { root?.render(<App api={api} />); await flush(); });
};
const button = (label: string): HTMLButtonElement => {
  const found = Array.from(view.querySelectorAll('button')).find(b => b.textContent?.trim() === label);
  if (!found) throw new Error(`No button ${label}`);
  return found;
};
const click = (label: string): Promise<void> => act(async () => { button(label).click(); await flush(); });
const setQuery = async (value: string): Promise<void> => {
  const input = view.querySelector<HTMLInputElement>('input[aria-label="Query"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input?.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const notices = (): string => Array.from(view.querySelectorAll('.inline-notice')).map(n => n.textContent).join('|');
const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
};

beforeEach(() => localStorage.clear());
afterEach(async () => { await act(async () => root?.unmount()); });

describe('#19-1 Diff only is not offered', () => {
  it('has no diffOnly option in any select, and keeps the other modes', async () => {
    await mount();
    const values = Array.from(view.querySelectorAll('option')).map(o => o.value);
    expect(values).not.toContain('diffOnly');
    expect(Array.from(view.querySelectorAll<HTMLOptionElement>('#pack-mode option')).map(o => o.value))
      .toEqual(['full', 'skeleton', 'directoryTree', 'matchedSnippets']);
  });
});

describe('#19-2 saved diffOnly', () => {
  it('returns full, keeps the other saved values, and is cleaned by the next save', async () => {
    localStorage.setItem(SETTINGS, JSON.stringify({ defaultPackMode: 'diffOnly', defaultTokenLimit: 12345, defaultFormat: 'xml', embeddingModel: 'keep' }));
    await mount();
    await act(async () => { view.querySelector<HTMLButtonElement>('[aria-label="Open Settings"]')?.click(); });
    await click('Save Settings');
    expect(view.querySelector<HTMLSelectElement>('#pack-mode')?.value).toBe('full');
    expect(JSON.parse(localStorage.getItem(SETTINGS) ?? '{}')).toMatchObject({ defaultPackMode: 'full', defaultTokenLimit: 12345, defaultFormat: 'xml', embeddingModel: 'keep' });
  });
  it.each([null, 7, {}, [], '', 'DIFFONLY', 'toString', '__proto__'])('falls back to full for %j', value => {
    localStorage.setItem(SETTINGS, JSON.stringify({ defaultPackMode: value }));
    expect(loadLlmSettings().defaultPackMode).toBe('full');
  });
  it.each(['full', 'skeleton', 'directoryTree', 'matchedSnippets'])('keeps %s', value => {
    localStorage.setItem(SETTINGS, JSON.stringify({ defaultPackMode: value }));
    expect(loadLlmSettings().defaultPackMode).toBe(value);
  });
  it('rejects diffOnly at the bridge with a clear error', () => {
    expect(() => toBuildInput({ candidates: [], format: 'markdown', maxFileSizeKB: 1, packMode: 'diffOnly' })).toThrow('Invalid output request.');
  });
});

describe('#19-4 changed files notice', () => {
  it('stays while the selection stays', async () => {
    await mount(); await click('Uncommitted'); await setQuery('typing only');
    await act(async () => { await flush(); });
    expect(notices()).toContain(`Selected 2 ${GIT}`);
  });
  it('goes away on Clear All', async () => {
    await mount(); await click('Uncommitted'); await click('Clear All');
    expect(notices()).not.toContain(GIT);
  });
  it('goes away when one file is unchecked', async () => {
    await mount(); await click('Uncommitted');
    await act(async () => { view.querySelector<HTMLInputElement>('input[aria-label="Include a.ts"]')?.click(); await flush(); });
    expect(notices()).not.toContain(GIT);
  });
  it('goes away on another search, also when it fails', async () => {
    await mount({ analyzeProjects: vi.fn(async () => { await flush(); throw new Error('search failed'); }) });
    await click('Uncommitted'); await setQuery('x'); await click('Analyze');
    await act(async () => { await flush(); await flush(); });
    expect(notices()).toContain('search failed');
    expect(notices()).not.toContain(GIT);
  });
  it('does not come back when a slow Git answer arrives during a search', async () => {
    const git = deferred<{ paths: string[]; comparedTo: string }>();
    const search = deferred<{ candidates: never[]; warnings: never[] }>();
    await mount({ listChangedFiles: vi.fn(() => git.promise), analyzeProjects: vi.fn(() => search.promise) });
    await click('Uncommitted'); await setQuery('x'); await click('Analyze');
    await act(async () => { git.resolve({ paths: ['a.ts'], comparedTo: 'HEAD' }); await flush(); });
    await act(async () => { search.resolve({ candidates: [], warnings: [] }); await flush(); });
    expect(notices()).not.toContain(GIT);
  });
  it('is shown again on a repeated selection, and for zero files', async () => {
    await mount({ listChangedFiles: vi.fn().mockResolvedValueOnce({ paths: ['a.ts'], comparedTo: 'HEAD' }).mockResolvedValue({ paths: [], comparedTo: 'HEAD' }) });
    await click('Uncommitted'); await click('Clear All'); await click('Uncommitted');
    expect(notices()).toContain(`Selected 0 ${GIT}`);
  });
  it('keeps Git errors visible after the attempt', async () => {
    await mount({ listChangedFiles: vi.fn(async () => { throw new Error('not a git repository'); }) });
    await click('Uncommitted'); await act(async () => { await flush(); });
    expect(notices()).toContain('not a git repository');
  });
});
