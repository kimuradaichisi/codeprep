// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { useSelectionNotice, type SelectionNotice } from './useSelectionNotice';

const GIT = 'Selected 2 changed files (compared to HEAD).';

const mount = (selectedKeys: readonly string[]) => {
  let latest: SelectionNotice | undefined;
  const Probe = (props: { keys: readonly string[]; searching: boolean }) => {
    latest = useSelectionNotice(props.keys, props.searching);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  const render = (keys: readonly string[], searching = false) => act(() => { root.render(<Probe keys={keys} searching={searching} />); });
  render(selectedKeys);
  return { render, notice: () => latest?.notice, show: (follows: boolean) => act(() => {
    if (follows) latest?.setSelectionNotice(GIT);
    else latest?.setNotice(GIT);
  }) };
};

describe('useSelectionNotice', () => {
  const selected = ['p1:a.ts', 'p1:b.ts'];

  it('keeps the notice while the selection is unchanged', () => {
    const view = mount(selected);
    view.show(true);
    view.render(selected);
    expect(view.notice()).toBe(GIT);
  });

  it('drops the notice when the selection is cleared', () => {
    const view = mount(selected);
    view.show(true);
    view.render([]);
    expect(view.notice()).toBeUndefined();
  });

  it('drops the notice when another search starts', () => {
    const view = mount(selected);
    view.show(true);
    view.render(selected, true);
    view.render(selected, false);
    expect(view.notice()).toBeUndefined();
  });

  it('keeps notices that do not describe the selection', () => {
    const view = mount(selected);
    view.show(false);
    view.render([], true);
    expect(view.notice()).toBe(GIT);
  });
});
