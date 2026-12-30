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
