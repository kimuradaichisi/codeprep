// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { loadLlmSettings } from './llmSettings';

const save = (value: unknown) => localStorage.setItem('codeprep_llm_settings', JSON.stringify(value));

describe('loadLlmSettings pack mode', () => {
  beforeEach(() => localStorage.clear());

  it('falls back to the default when the saved mode is diffOnly', () => {
    save({ defaultPackMode: 'diffOnly', defaultTokenLimit: 1234 });
    expect(loadLlmSettings()).toMatchObject({ defaultPackMode: 'full', defaultTokenLimit: 1234 });
  });

  it('keeps a supported saved mode', () => {
    save({ defaultPackMode: 'skeleton' });
    expect(loadLlmSettings().defaultPackMode).toBe('skeleton');
  });

  it('falls back to the default when the saved mode is not a string', () => {
    save({ defaultPackMode: 7 });
    expect(loadLlmSettings().defaultPackMode).toBe('full');
  });
});
