// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialWorkspaceState } from './workspaceState';

const save = (value: unknown) => localStorage.setItem('codeprep_llm_settings', JSON.stringify(value));

describe('createInitialWorkspaceState', () => {
  beforeEach(() => localStorage.clear());

  it('uses the saved default token limit', () => {
    save({ defaultTokenLimit: 12345 });
    expect(createInitialWorkspaceState().tokenLimit).toBe(12345);
  });

  it('uses the Settings default when nothing is saved', () => {
    expect(createInitialWorkspaceState().tokenLimit).toBe(40000);
  });

  it.each([0, -1, null, 'abc'])('ignores the invalid saved limit %s', value => {
    save({ defaultTokenLimit: value });
    expect(createInitialWorkspaceState().tokenLimit).toBe(40000);
  });
});
