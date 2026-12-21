// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import { SESSION_STATE_KEY } from '../model/sessionState';
import type { DesktopWorkspace } from '../types';
import { useDesktopWorkspace } from './useDesktopWorkspace';

const project = { id: 'p1', name: 'app', rootPath: 'C:/app' };
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

const mount = async (files: readonly string[]) => {
  const api = createMockDesktopApi({
    listProjects: vi.fn(async () => [project]),
    listProjectFiles: vi.fn(async () => files.map(relativePath => ({ relativePath, size: 40 }))),
  });
  const result: { current?: DesktopWorkspace } = {};
  const Probe = () => { result.current = useDesktopWorkspace(api); return null; };
  await act(async () => { createRoot(document.createElement('div')).render(<Probe />); await flush(); });
  return result;
};

const stored = (): Record<string, unknown> => JSON.parse(localStorage.getItem(SESSION_STATE_KEY) ?? '{}');

describe('session restore', () => {
  beforeEach(() => localStorage.clear());

  it('restores the saved selection (existing files only), request and format', async () => {
    localStorage.setItem(SESSION_STATE_KEY, JSON.stringify({
      selectedKeys: ['p1:src/a.ts', 'p1:src/gone.ts'], requestKind: 'review', requestText: 'Review it', partTokenLimit: 8000, includeZipReadme: false, format: 'xml',
    }));
    const result = await mount(['src/a.ts', 'src/b.ts']);
    expect(result.current?.selectedKeys).toEqual(['p1:src/a.ts']);
    expect(result.current?.format).toBe('xml');
    expect(result.current?.outputPanel.requestText).toBe('Review it');
    expect(result.current?.outputPanel.partTokenLimit).toBe(8000);
    expect(result.current?.outputPanel.includeZipReadme).toBe(false);
  });

  it('keeps defaults when nothing was saved or the saved data is broken', async () => {
    localStorage.setItem(SESSION_STATE_KEY, '{broken');
    const result = await mount(['src/a.ts']);
    expect(result.current?.selectedKeys).toEqual([]);
    expect(result.current?.outputPanel.partTokenLimit).toBe(20000);
  });

  it('saves changes after restoring and does not overwrite the saved state before restoring', async () => {
    localStorage.setItem(SESSION_STATE_KEY, JSON.stringify({ selectedKeys: ['p1:src/a.ts'], requestText: 'keep' }));
    const result = await mount(['src/a.ts', 'src/b.ts']);
    expect(stored().requestText).toBe('keep');
    await act(async () => { result.current?.outputPanel.setRequestText('changed'); });
    expect(stored().requestText).toBe('changed');
    expect(stored().selectedKeys).toEqual(['p1:src/a.ts']);
  });

  it('does not write anything while there are no project files', async () => {
    await mount([]);
    expect(localStorage.getItem(SESSION_STATE_KEY)).toBeNull();
  });
});
