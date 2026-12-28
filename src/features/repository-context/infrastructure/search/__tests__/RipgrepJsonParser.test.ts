import { describe, expect, it } from 'vitest';
import { parseRipgrepJson } from '../RipgrepJsonParser';

describe('parseRipgrepJson', () => {
  it('should parse match and context events, merging overlapping excerpts', () => {
    const output = [
      JSON.stringify({
        type: 'match',
        data: {
          path: { text: 'src/app.ts' },
          line_number: 3,
          lines: { text: 'three\n' }
        }
      }),
      JSON.stringify({
        type: 'context',
        data: {
          path: { text: 'src/app.ts' },
          line_number: 2,
          lines: { text: 'two\n' }
        }
      }),
      JSON.stringify({
        type: 'context',
        data: {
          path: { text: 'src/app.ts' },
          line_number: 4,
          lines: { text: 'four\n' }
        }
      }),
      JSON.stringify({
        type: 'match',
        data: {
          path: { text: 'src/index.ts' },
          line_number: 10,
          lines: { text: 'const main = () => {};\n' }
        }
      }),
      'invalid json',
      JSON.stringify({ type: 'other' })
    ].join('\n');

    const result = parseRipgrepJson(output);

    expect(result).toEqual([
      {
        relativePath: 'src/app.ts',
        excerpts: [
          { startLine: 2, endLine: 4, content: 'two\nthree\nfour\n' }
        ]
      },
      {
        relativePath: 'src/index.ts',
        excerpts: [
          { startLine: 10, endLine: 10, content: 'const main = () => {};\n' }
        ]
      }
    ]);
  });
});

const matchEvent = (path: Readonly<Record<string, string>>, lineNumber = 1): string =>
  JSON.stringify({ type: 'match', data: { path, line_number: lineNumber, lines: { text: `line ${lineNumber}\n` } } });

const pathsOf = (output: string, platform?: NodeJS.Platform): readonly string[] =>
  parseRipgrepJson(output, platform).map(match => match.relativePath);

describe('parseRipgrepJson path separators', () => {
  const backslashed = matchEvent({ text: 'src\\search\\app.ts' });

  it('uses "/" for Windows paths', () => {
    expect(pathsOf(backslashed, 'win32')).toEqual(['src/search/app.ts']);
  });

  it('merges both spellings of one Windows file', () => {
    const output = [backslashed, matchEvent({ text: 'src/search/app.ts' }, 2)].join('\n');

    expect(parseRipgrepJson(output, 'win32')).toEqual([{
      relativePath: 'src/search/app.ts',
      excerpts: [{ startLine: 1, endLine: 2, content: 'line 1\nline 2\n' }],
    }]);
  });

  it.each(['linux', 'darwin'] as const)('keeps "\\" as part of a file name on %s', platform => {
    expect(pathsOf(matchEvent({ text: 'docs/a\\b.md' }), platform)).toEqual(['docs/a\\b.md']);
  });

  it('follows the running platform by default', () => {
    const expected = process.platform === 'win32' ? 'src/search/app.ts' : 'src\\search\\app.ts';

    expect(pathsOf(backslashed)).toEqual([expected]);
  });

  it('still ignores a path reported as base64 bytes', () => {
    expect(pathsOf(matchEvent({ bytes: 'c3Jj/2EudHM=' }), 'win32')).toEqual([]);
  });
});

describe('parseRipgrepJson result order', () => {
  const files = ['src/b.ts', 'src/a/z.ts', 'docs/x.md', 'src/B.ts', 'src/a.ts'];
  const outputOf = (paths: readonly string[]): string => paths.map(text => matchEvent({ text })).join('\n');

  it('orders files by code point, whatever order ripgrep reports them in', () => {
    const expected = ['docs/x.md', 'src/B.ts', 'src/a.ts', 'src/a/z.ts', 'src/b.ts'];

    expect(pathsOf(outputOf(files))).toEqual(expected);
    expect(pathsOf(outputOf([...files].reverse()))).toEqual(expected);
  });
});
