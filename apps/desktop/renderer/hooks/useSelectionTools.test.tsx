// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import { useSelectionTools, type SelectionToolsProps } from './useSelectionTools';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const projects = [{ id: 'p1', name: 'Demo', rootPath: 'C:/demo' }];
const projectFiles = ['src/a.ts', 'src/a.test.ts'].map((relativePath) => ({
  projectId: 'p1', relativePath, reasons: [], excluded: false, score: 0, size: 1,
}));

const mount = () => {
  let tools: SelectionToolsProps | undefined;
  let clear = (): void => undefined;
  const Probe = () => {
    const [selectedKeys, setSelectedKeys] = useState<readonly string[]>(['p1:src/a.ts']);
    clear = () => setSelectedKeys([]);
    tools = useSelectionTools(createMockDesktopApi(), {
      projects,
      projectFiles,
      selectedKeys,
      selectFiles: (files) => setSelectedKeys(files.map((f) => `${f.projectId}:${f.relativePath}`)),
    });
    return null;
  };
  act(() => { createRoot(document.createElement('div')).render(<Probe />); });
  return { tools: () => tools!, clear: () => act(() => clear()) };
};

type View = ReturnType<typeof mount>;

const actions: ReadonlyArray<readonly [string, RegExp, (view: View) => void]> = [
  ['adding tests', /^Added 1 test files\./, (view) => view.tools().addSuggestedTests()],
  ['loading a selection set', /^Loaded set "one"/, (view) => view.tools().loadSet('one', 'replace')],
  ['selecting from text', /from the text\.$/, (view) => view.tools().selectFromText('replace')],
];

describe('useSelectionTools notices', () => {
  beforeEach(() => localStorage.clear());

  it.each(actions)('drops the notice of %s when the selection is cleared', (_name, expected, run) => {
    const view = mount();
    act(() => view.tools().saveSet('one'));
    act(() => view.tools().setPasteText('src/a.test.ts'));

    act(() => run(view));
    expect(view.tools().notice).toMatch(expected);

    view.clear();
    expect(view.tools().notice).toBeUndefined();
  });

  it('drops the notice of adding related files when the selection is cleared', async () => {
    const view = mount();

    await act(async () => { await view.tools().findRelated('p1', 'src/a.ts', 'tests'); });
    expect(view.tools().notice).toBeDefined();

    view.clear();
    expect(view.tools().notice).toBeUndefined();
  });

  it('keeps the notice of saving a set, which does not describe the selection', () => {
    const view = mount();
    act(() => view.tools().saveSet('one'));

    view.clear();
    expect(view.tools().notice).toContain('Saved set "one"');
  });
});
