import { describe, expect, it } from 'vitest';
import { someLine } from '../someLine';

function visited(content: string): string[] {
  const lines: string[] = [];
  someLine(content, (line) => {
    lines.push(line);
    return false;
  });
  return lines;
}

describe('someLine', () => {
  it.each(['', 'a', 'a\nb', 'a\nb\n', '\n\n', 'a\r\nb\r\n'])('visits the same lines as split for %j', (content) => {
    expect(visited(content)).toEqual(content.split('\n'));
  });

  it('stops at the first matching line', () => {
    const lines: string[] = [];
    const found = someLine('a\nb\nc', (line) => {
      lines.push(line);
      return line === 'b';
    });
    expect(found).toBe(true);
    expect(lines).toEqual(['a', 'b']);
  });

  it('finds a match on the last line', () => {
    expect(someLine('a\nb', (line) => line === 'b')).toBe(true);
  });
});
