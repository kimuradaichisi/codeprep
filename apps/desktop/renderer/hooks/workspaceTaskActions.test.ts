import { describe, expect, it, vi } from 'vitest';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import type { ConfirmFn } from './handoffSafety';
import { copyPackContent } from './workspaceTaskActions';
import { initialWorkspaceState, type SetWorkspace, type WorkspaceState } from './workspaceState';

const awsKey = 'AKIA' + 'ABCDEFGHIJKLMNOP';

const run = async (packContent: string, confirm: ConfirmFn) => {
  const api = createMockDesktopApi();
  let state: WorkspaceState = { ...initialWorkspaceState, packContent };
  const set: SetWorkspace = action => { state = typeof action === 'function' ? action(state) : action; };
  await copyPackContent(api, set, state, 'content', confirm);
  return { api, notice: state.searchNotice };
};

describe('copyPackContent secret guard', () => {
  it('copies clean content without asking', async () => {
    const confirm = vi.fn<ConfirmFn>(() => true);
    const { api, notice } = await run('## File: a.ts\nok\n', confirm);
    expect(confirm).not.toHaveBeenCalled();
    expect(api.copyOutput).toHaveBeenCalledWith('## File: a.ts\nok');
    expect(notice).toBe('Context pack (content) copied to clipboard.');
  });

  it('asks before copying secrets and stops when declined', async () => {
    const confirm = vi.fn<ConfirmFn>(() => false);
    const { api, notice } = await run(`key=${awsKey}\n`, confirm);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0]).not.toContain(awsKey);
    expect(api.copyOutput).not.toHaveBeenCalled();
    expect(notice).toMatch(/^Cancelled: possible secrets/);
  });

  it('copies when the user accepts', async () => {
    const { api } = await run(`key=${awsKey}\n`, vi.fn<ConfirmFn>(() => true));
    expect(api.copyOutput).toHaveBeenCalled();
  });

  it('reports an empty pack without asking', async () => {
    const confirm = vi.fn<ConfirmFn>(() => true);
    const { notice } = await run('', confirm);
    expect(confirm).not.toHaveBeenCalled();
    expect(notice).toBe('Build a context pack before copying.');
  });
});
