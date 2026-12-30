// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { createMockDesktopApi } from '../testUtils/mockDesktopApi';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const setValue = (input: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

const click = (container: Element, matches: (button: HTMLButtonElement) => boolean) => act(async () => {
  const button = Array.from(container.querySelectorAll('button')).find(matches);
  if (!button) throw new Error('Button not found');
  button.click();
});

const openAndRender = async () => {
  const container = document.createElement('div');
  await act(async () => { createRoot(container).render(<App api={createMockDesktopApi()} />); });
  const tokens = () => container.querySelector('#token-limit') as HTMLInputElement;
  const openSettings = () => click(container, b => Boolean(b.textContent?.includes('Settings')));
  const save = () => click(container, b => b.textContent === 'Save Settings');
  const defaultLimit = () => container.querySelector('.modal-container input[step="1000"]') as HTMLInputElement;
  return { tokens, openSettings, save, defaultLimit };
};

describe('App settings and the Tokens field', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the working value when the default limit is unchanged', async () => {
    const view = await openAndRender();
    await setValue(view.tokens(), '12000');
    await view.openSettings();
    await view.save();
    expect(view.tokens().value).toBe('12000');
  });

  it('applies the default limit when it was changed and saved', async () => {
    const view = await openAndRender();
    await setValue(view.tokens(), '12000');
    await view.openSettings();
    await setValue(view.defaultLimit(), '30000');
    await view.save();
    expect(view.tokens().value).toBe('30000');
  });
});

const setSelect = (select: HTMLSelectElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
});

const saveDefaults = (defaults: Record<string, unknown>) =>
  localStorage.setItem('codeprep_llm_settings', JSON.stringify(defaults));

// The session is restored once the files of a project are listed.
const apiWithFiles = () => ({
  ...createMockDesktopApi(),
  listProjects: async () => [{ id: 'p1', name: 'Demo', rootPath: 'C:/demo' }],
  listProjectFiles: async () => [{ relativePath: 'a.ts', size: 1 }],
});

const openOutput = async () => {
  const container = document.createElement('div');
  await act(async () => { createRoot(container).render(<App api={apiWithFiles()} />); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const select = (selector: string) => container.querySelector(selector) as HTMLSelectElement;
  const format = () => select('#output-format');
  const packMode = () => select('#pack-mode');
  const openSettings = () => click(container, b => Boolean(b.textContent?.includes('Settings')));
  const save = () => click(container, b => b.textContent === 'Save Settings');
  const defaultFormat = () => select('.modal-container select');
  return { format, packMode, openSettings, save, defaultFormat };
};

describe('App settings, output format and pack mode', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the working values when the defaults are unchanged', async () => {
    const view = await openOutput();
    await setSelect(view.format(), 'json');
    await setSelect(view.packMode(), 'skeleton');
    await view.openSettings();
    await view.save();
    expect([view.format().value, view.packMode().value]).toEqual(['json', 'skeleton']);
  });

  it('applies only the default that was changed', async () => {
    const view = await openOutput();
    await setSelect(view.packMode(), 'skeleton');
    await view.openSettings();
    await setSelect(view.defaultFormat(), 'xml');
    await view.save();
    expect([view.format().value, view.packMode().value]).toEqual(['xml', 'skeleton']);
  });

  it('starts with the saved defaults', async () => {
    saveDefaults({ defaultFormat: 'xml', defaultPackMode: 'skeleton' });
    const view = await openOutput();
    expect([view.format().value, view.packMode().value]).toEqual(['xml', 'skeleton']);
  });

  it('prefers the restored session format over the default', async () => {
    saveDefaults({ defaultFormat: 'xml' });
    localStorage.setItem('codeprep:session', JSON.stringify({ format: 'json' }));
    const view = await openOutput();
    expect(view.format().value).toBe('json');
  });

  it('ignores a saved format that does not exist', async () => {
    saveDefaults({ defaultFormat: 'yaml' });
    const view = await openOutput();
    expect(view.format().value).toBe('markdown');
  });
});
