import { describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../DesktopApi';
import { analyzeWorkspace } from './workspaceAnalysis';

const project = { id: 'p', name: 'P', rootPath: '/repo' };

const search = (warnings: readonly unknown[]) => {
  const api = { analyzeProjects: vi.fn().mockResolvedValue({ candidates: [], warnings }) } as unknown as DesktopApi;
  return analyzeWorkspace(api, 'order', 'text', 2, [project]);
};

describe('analyzeWorkspace text search', () => {
  it('shows the warnings of the search', async () => {
    const notice = (await search([{ message: 'lines were left out' }, { message: 'second' }])).searchNotice;

    expect(notice).toBe('lines were left out\nsecond');
  });

  it('shows no notice without warnings', async () => {
    expect((await search([])).searchNotice).toBeUndefined();
  });
});
