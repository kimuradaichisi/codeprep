import { describe, expect, it } from 'vitest';
import { MAX_MATCHES_PER_FILE, parseRipgrepJson } from '../RipgrepJsonParser';

const SHIFT_JIS_LINE = Buffer.concat([Buffer.from('export const order = 1; // '), Buffer.from([0x92, 0x8d, 0x0a])]);

const line = (lineNumber: number, lines: object) =>
  JSON.stringify({ type: 'match', data: { path: { text: 'src/w.ts' }, line_number: lineNumber, lines } });

describe('parseRipgrepJson with lines that are not UTF-8', () => {
  it('keeps them apart from the excerpts', () => {
    const output = [line(1, { text: 'order\n' }), line(2, { bytes: SHIFT_JIS_LINE.toString('base64') })].join('\n');

    const [match] = parseRipgrepJson(output);

    expect(match?.excerpts).toEqual([{ startLine: 1, endLine: 1, content: 'order\n' }]);
    expect(match?.undecodedLines?.[0]).toMatch(/^export const order = 1; \/\/ /);
  });

  it('keeps none of them beyond the limit', () => {
    const output = Array.from({ length: MAX_MATCHES_PER_FILE + 5 }, (_, i) =>
      line(i + 1, { bytes: SHIFT_JIS_LINE.toString('base64') })).join('\n');

    expect(parseRipgrepJson(output)[0]?.undecodedLines).toHaveLength(MAX_MATCHES_PER_FILE);
  });

  it('adds nothing when every line is UTF-8', () => {
    expect(parseRipgrepJson(line(1, { text: 'order\n' }))[0]).not.toHaveProperty('undecodedLines');
  });
});
