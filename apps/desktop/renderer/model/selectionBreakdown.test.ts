import { describe, expect, it } from 'vitest';
import type { AnalyzedCandidate } from '../../../../src/features/repository-context/application/ports';
import { MAX_BREAKDOWN_ROWS, NO_EXTENSION_LABEL, ROOT_LABEL, summarizeSelection } from './selectionBreakdown';

const file = (relativePath: string, size?: number, projectId = 'p1'): AnalyzedCandidate => ({
  projectId, relativePath, reasons: ['pathAffinity'], excluded: false, score: 0, size,
});

describe('summarizeSelection', () => {
  it('returns empty totals when nothing is selected', () => {
    expect(summarizeSelection([file('a.ts', 100)], [])).toEqual({ files: 0, tokens: 0, unknownSize: 0, byExtension: [], byFolder: [] });
    expect(summarizeSelection([], ['p1:a.ts']).files).toBe(0);
  });

  it('counts only selected files and groups by top folder and extension', () => {
    const files = [file('src/a.ts', 400), file('src/b.TS', 400), file('src/c.css', 40), file('docs/x.md', 80), file('README.md', 8), file('Makefile', 4), file('skip.ts', 999)];
    const keys = ['p1:src/a.ts', 'p1:src/b.TS', 'p1:src/c.css', 'p1:docs/x.md', 'p1:README.md', 'p1:Makefile'];
    const result = summarizeSelection(files, keys);
    expect(result.files).toBe(6);
    expect(result.tokens).toBe(100 + 100 + 10 + 20 + 2 + 1);
    expect(result.byFolder).toEqual([
      { label: 'src/', files: 3, tokens: 210 },
      { label: 'docs/', files: 1, tokens: 20 },
      { label: ROOT_LABEL, files: 2, tokens: 3 },
    ]);
    expect(result.byExtension).toEqual([
      { label: '.ts', files: 2, tokens: 200 },
      { label: '.md', files: 2, tokens: 22 },
      { label: '.css', files: 1, tokens: 10 },
      { label: NO_EXTENSION_LABEL, files: 1, tokens: 1 },
    ]);
  });

  it('normalizes backslashes, treats dotfiles as having no extension, and counts unknown sizes', () => {
    const result = summarizeSelection([file('src\\a.ts'), file('.gitignore', 20)], ['p1:src/a.ts', 'p1:.gitignore']);
    expect(result.unknownSize).toBe(1);
    expect(result.byFolder.map(row => row.label).sort()).toEqual([ROOT_LABEL, 'src/'].sort());
    expect(result.byExtension.map(row => row.label)).toContain(NO_EXTENSION_LABEL);
  });

  it('keeps files with the same path in different projects separate', () => {
    const files = [file('a.ts', 40, 'p1'), file('a.ts', 80, 'p2')];
    expect(summarizeSelection(files, ['p2:a.ts']).tokens).toBe(20);
  });

  it('folds rows beyond the limit into an "others" row', () => {
    const files = Array.from({ length: 12 }, (_, i) => file(`dir${i}/f.ts`, (i + 1) * 4));
    const keys = files.map(f => `p1:${f.relativePath}`);
    const rows = summarizeSelection(files, keys).byFolder;
    expect(rows).toHaveLength(MAX_BREAKDOWN_ROWS);
    expect(rows.at(-1)).toEqual({ label: '(5 others)', files: 5, tokens: 1 + 2 + 3 + 4 + 5 });
  });
});
