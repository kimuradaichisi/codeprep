import { describe, expect, it, vi } from 'vitest';
import { createMockDesktopApi } from '../../testUtils/mockDesktopApi';
import { selectFromText, selectGitChanges, suggestTestFiles } from './selectionToolActions';

const files = [
  { projectId: 'p1', relativePath: 'src/app.ts' },
  { projectId: 'p1', relativePath: 'src/app.test.ts' },
  { projectId: 'p1', relativePath: 'src/lib/util.ts' },
  { projectId: 'p1', relativePath: 'tests/lib/util.ts' },
  { projectId: 'p2', relativePath: 'main.py' },
];
const p1 = { id: 'p1', name: 'app', rootPath: 'C:/app' };
const p2 = { id: 'p2', name: 'api', rootPath: 'C:/api' };

describe('selectFromText', () => {
  it('selects matched files and explains ambiguous and unknown references', () => {
    const select = vi.fn();
    const notice = selectFromText('at x (C:\\app\\src\\app.ts:3:1)\nlib/util.ts\nnope/x.ts', files, select);
    expect(select).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/app.ts' }]);
    expect(notice).toBe('Selected 1 files from the text.\nAmbiguous (refine the path): lib/util.ts (2)\nNot in project: nope/x.ts');
  });

  it('does not select anything when the text has no paths', () => {
    const select = vi.fn();
    expect(selectFromText('just words', files, select)).toBe('No file paths were found in the text.');
    expect(select).not.toHaveBeenCalled();
  });

  it('truncates long lists of unmatched references', () => {
    const text = Array.from({ length: 12 }, (_, i) => `missing${i}.ts`).join(' ');
    expect(selectFromText(text, files, vi.fn())).toContain('…(+2)');
  });
});

describe('selectGitChanges', () => {
  it('selects changed files that are in the file list and reports skipped ones and errors', async () => {
    const api = createMockDesktopApi({
      listChangedFiles: vi.fn(async (projectId: string) => {
        if (projectId === 'p2') throw new Error('This project is not a git repository.');
        return { paths: ['src/app.ts', 'dist/out.js'], comparedTo: 'HEAD' };
      }),
    });
    const select = vi.fn();
    const notice = await selectGitChanges(api, [p1, p2], files, { mode: 'working' }, select);
    expect(select).toHaveBeenCalledWith([{ projectId: 'p1', relativePath: 'src/app.ts' }]);
    expect(notice).toBe('Selected 1 changed files (compared to HEAD).\n1 changed files are excluded from the file list and were skipped.\napi: This project is not a git repository.');
  });

  it('does not change the selection when nothing changed', async () => {
    const select = vi.fn();
    const notice = await selectGitChanges(createMockDesktopApi(), [p1], files, { mode: 'base' }, select);
    expect(select).not.toHaveBeenCalled();
    expect(notice).toBe('Selected 0 changed files (compared to HEAD).');
  });

  it('asks for a project when none is registered', async () => {
    expect(await selectGitChanges(createMockDesktopApi(), [], files, { mode: 'working' }, vi.fn())).toBe('Add a project first.');
  });
});

describe('suggestTestFiles', () => {
  it('suggests tests for selected files that are not selected yet', () => {
    expect(suggestTestFiles(['p1:src/app.ts'], files)).toEqual([{ projectId: 'p1', relativePath: 'src/app.test.ts' }]);
  });

  it('skips tests that are already selected and ignores malformed keys', () => {
    expect(suggestTestFiles(['p1:src/app.ts', 'p1:src/app.test.ts', 'broken'], files)).toEqual([]);
  });

  it('does not look for tests across projects', () => {
    expect(suggestTestFiles(['p2:app.ts'], files)).toEqual([]);
  });
});
