// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const setValue = (input: Element | null, value: string) => act(async () => {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, value);
  input?.dispatchEvent(new Event('input', { bubbles: true }));
});

const mount = async () => {
  const view = document.createElement('div');
  await act(async () => { createRoot(view).render(<App api={createMockDesktopApi()} />); });
  const button = (label: string) =>
    Array.from(view.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
  const alerts = () => Array.from(view.querySelectorAll('[role="alert"]'), (a) => a.textContent).join(' ');
  return { view, button, alerts, tokens: () => view.querySelector('#token-limit') };
};

describe('an empty Tokens field', () => {
  beforeEach(() => localStorage.clear());

  it('blocks both actions that send the limit until it is valid', async () => {
    const app = await mount();
    await act(async () => app.button('Task Context').click());
    await setValue(app.view.querySelector('textarea[aria-label="Task description"]'), 'fix');
    await setValue(app.view.querySelector('input[aria-label="Selected entry points"]'), 'a.ts');

    await setValue(app.tokens(), '');

    expect(app.button('Generate output').disabled).toBe(true);
    expect(app.button('Build Context Pack').disabled).toBe(true);
    expect(app.alerts()).toContain('generate output');
    expect(app.alerts()).toContain('build the context pack');

    await setValue(app.tokens(), '5000');

    expect(app.button('Generate output').disabled).toBe(false);
    expect(app.button('Build Context Pack').disabled).toBe(false);
    expect(app.alerts()).toBe('');
  });
});
