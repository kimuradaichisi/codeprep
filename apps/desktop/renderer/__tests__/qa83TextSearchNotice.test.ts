/*
 * Independent verification of Redmine #83 (claude-qa).
 */
import { describe, expect, it, vi } from 'vitest';
import type { DesktopApi } from '../../DesktopApi';
import { analyzeWorkspace } from '../hooks/workspaceAnalysis';

const project = { id: 'p', name: 'P', rootPath: '/repo' };
const warning = { kind: 'matchLimit', projectId: 'p', message: 'Only the first 1000 matching lines of a file were searched.' };

const search = (warnings: readonly unknown[]) => {
  const api = { analyzeProjects: vi.fn().mockResolvedValue({ candidates: [], warnings }) } as unknown as DesktopApi;
  return analyzeWorkspace(api, 'order', 'text', 2, [project]);
};

describe('#83 Desktop text search', () => {
  it('shows the warning about lines left out', async () => {
    expect((await search([warning])).searchNotice).toContain(warning.message);
  });

  it('shows no notice when nothing was left out', async () => {
    expect((await search([])).searchNotice).toBeUndefined();
  });
});
