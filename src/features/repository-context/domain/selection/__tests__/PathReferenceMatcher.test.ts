import { describe, expect, it } from 'vitest';
import { extractPathReferences, matchPathReferences, type FileRef } from '../PathReferenceMatcher';

const files: readonly FileRef[] = [
  { projectId: 'p1', relativePath: 'src/app.ts' },
  { projectId: 'p1', relativePath: 'src/lib/util.ts' },
  { projectId: 'p1', relativePath: 'tests/lib/util.ts' },
  { projectId: 'p1', relativePath: 'app.ts' },
  { projectId: 'p1', relativePath: 'docs/設計.md' },
  { projectId: 'p2', relativePath: 'server/main.py' },
];

describe('extractPathReferences', () => {
  it('extracts paths from Node, Windows, and Python stack traces', () => {
    const text = [
      'Error: boom',
      '    at run (/home/me/repo/src/app.ts:12:5)',
      '    at D:\\work\\repo\\src\\lib\\util.ts:3:1',
      '  File "server/main.py", line 7, in <module>',
    ].join('\n');
    expect(extractPathReferences(text)).toEqual(['/home/me/repo/src/app.ts', 'd:/work/repo/src/lib/util.ts', 'server/main.py']);
  });

  it('deduplicates references and ignores plain words and numbers', () => {
    expect(extractPathReferences('see ./src/app.ts and src/app.ts; version 1.2.3 is fine')).toEqual(['src/app.ts']);
  });

  it('returns nothing for empty or path-free text', () => {
    expect(extractPathReferences('')).toEqual([]);
    expect(extractPathReferences('nothing to see here')).toEqual([]);
  });

  it('collapses escaped backslashes from JSON logs', () => {
    const references = extractPathReferences('{"file":"D:\\\\work\\\\repo\\\\src\\\\app.ts"}');
    expect(references).toEqual(['d:/work/repo/src/app.ts']);
    expect(matchPathReferences(references, files).matched).toEqual([{ projectId: 'p1', relativePath: 'src/app.ts' }]);
  });

  it('keeps non-ASCII file names', () => {
    expect(extractPathReferences('更新: docs/設計.md を見て')).toEqual(['docs/設計.md']);
  });
});

describe('matchPathReferences', () => {
  it('matches absolute paths to the most specific project file', () => {
    const result = matchPathReferences(['/home/me/repo/src/app.ts'], files);
    expect(result.matched).toEqual([{ projectId: 'p1', relativePath: 'src/app.ts' }]);
  });

  it('matches partial paths when they are unique', () => {
    expect(matchPathReferences(['main.py'], files).matched).toEqual([{ projectId: 'p2', relativePath: 'server/main.py' }]);
  });

  it('reports ambiguous partial paths with their options', () => {
    const result = matchPathReferences(['lib/util.ts'], files);
    expect(result.matched).toEqual([]);
    expect(result.ambiguous).toEqual([{ reference: 'lib/util.ts', options: [files[1], files[2]] }]);
  });

  it('matches case-insensitively and reports unmatched references', () => {
    const result = matchPathReferences(['SRC/APP.TS', 'missing/file.ts'], files);
    expect(result.matched).toEqual([{ projectId: 'p1', relativePath: 'src/app.ts' }]);
    expect(result.unmatched).toEqual(['missing/file.ts']);
  });

  it('matches paths glued to Japanese text without treating ASCII prefixes as boundaries', () => {
    const references = extractPathReferences('これはdocs/設計.mdの話。myapp.ts も見て');
    const result = matchPathReferences(references, files);
    expect(result.matched).toEqual([{ projectId: 'p1', relativePath: 'docs/設計.md' }]);
    expect(result.unmatched).toEqual(['myapp.ts']);
  });

  it('returns empty results when there are no files', () => {
    expect(matchPathReferences(['src/app.ts'], [])).toEqual({ matched: [], ambiguous: [], unmatched: ['src/app.ts'] });
  });
});
