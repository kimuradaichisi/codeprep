import { describe, expect, it } from 'vitest';
import { buildHandoffParts, composeHandoff, estimateTokens, splitOutput } from '../OutputSplitter';
import { buildHandoffReadme } from '../HandoffReadme';
import { REQUEST_TEMPLATES, isRequestKind, requestTemplateText } from '../RequestTemplates';

const section = (path: string, chars: number): string => `## File: ${path}\n\`\`\`\n${'x'.repeat(chars)}\n\`\`\`\n`;

describe('splitOutput', () => {
  it('returns the text unchanged when it fits', () => {
    expect(splitOutput('small', 100)).toEqual(['small']);
    expect(splitOutput('', 100)).toEqual([]);
    expect(splitOutput('anything', 0)).toEqual(['anything']);
  });

  it('splits at file boundaries without breaking files', () => {
    const output = `## Directory Structure\n\`\`\`\ntree\n\`\`\`\n\n${section('a.ts', 300)}\n${section('b.ts', 300)}\n${section('c.ts', 300)}`;
    const parts = splitOutput(output, 100);
    expect(parts.join('')).toBe(output);
    expect(parts.length).toBe(3);
    expect(parts.every(part => estimateTokens(part) <= 100)).toBe(true);
    expect(parts[0]).toContain('## File: a.ts');
    expect(parts[1].startsWith('## File: b.ts')).toBe(true);
    expect(parts[2].startsWith('## File: c.ts')).toBe(true);
    expect(splitOutput(output, 200)).toHaveLength(2);
  });

  it('splits xml output at <file> elements', () => {
    const output = `<files>\n  <file path="a.ts">\n${'a'.repeat(400)}\n  </file>\n  <file path="b.ts">\n${'b'.repeat(400)}\n  </file>\n</files>\n`;
    const parts = splitOutput(output, 150);
    expect(parts.join('')).toBe(output);
    expect(parts.some(part => part.trimStart().startsWith('<file path="b.ts">'))).toBe(true);
  });

  it('splits a single oversized file by lines and very long lines by characters', () => {
    const lines = Array.from({ length: 50 }, (_, i) => `line ${i} ${'y'.repeat(30)}`).join('\n');
    const parts = splitOutput(`## File: big.ts\n${lines}\n${'z'.repeat(2000)}\n`, 100);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.every(part => estimateTokens(part) <= 100)).toBe(true);
    const joined = parts.join('');
    expect(Array.from({ length: 50 }, (_, i) => `line ${i} `).every(prefix => joined.includes(prefix))).toBe(true);
    expect(joined.split('z').length - 1).toBe(2000);
  });

  it('adds a continuation header and reopens the fence for the rest of a markdown file', () => {
    const body = Array.from({ length: 120 }, (_, i) => `row ${i} ${'q'.repeat(20)}`).join('\n');
    const parts = splitOutput(`## File: src/big.ts\n\`\`\`\n${body}\n\`\`\`\n`, 200);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts[0].startsWith('## File: src/big.ts\n```\n')).toBe(true);
    expect(parts[0].endsWith('\n```\n')).toBe(true);
    for (const part of parts.slice(1)) expect(part.startsWith('## File: src/big.ts (continued)\n```\n')).toBe(true);
    expect(parts.every(part => estimateTokens(part) <= 200)).toBe(true);
    expect(parts.every(part => (part.match(/^```$/gm) ?? []).length % 2 === 0)).toBe(true);
    const rows = parts.join('').match(/^row \d+ /gm) ?? [];
    expect(rows).toHaveLength(120);
  });

  it('marks continued parts of an oversized xml file', () => {
    const body = Array.from({ length: 120 }, (_, i) => `row ${i} ${'q'.repeat(20)}`).join('\n');
    const parts = splitOutput(`  <file path="src/big.ts">\n${body}\n  </file>\n`, 200);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts[0].startsWith('  <file path="src/big.ts">\n')).toBe(true);
    for (const part of parts.slice(1)) expect(part.startsWith('<!-- continued: src/big.ts -->\n')).toBe(true);
  });

  it('keeps small files after an oversized one intact', () => {
    const body = Array.from({ length: 120 }, (_, i) => `row ${i} ${'q'.repeat(20)}`).join('\n');
    const small = '## File: small.ts\n```\nok\n```\n';
    const parts = splitOutput(`## File: big.ts\n\`\`\`\n${body}\n\`\`\`\n${small}`, 200);
    expect(parts.at(-1)).toContain(small);
  });
});

describe('buildHandoffParts', () => {
  it('prepends the request to a single part', () => {
    expect(buildHandoffParts('Please review.', 'body', 100)).toEqual(['Please review.\n\n---\n\nbody']);
    expect(buildHandoffParts('  ', 'body', 100)).toEqual(['body']);
    expect(buildHandoffParts('req', '', 100)).toEqual([]);
  });

  it('labels multiple parts and puts the request only in the first part', () => {
    const output = `${section('a.ts', 300)}${section('b.ts', 300)}`;
    const parts = buildHandoffParts('Find the bug.', output, 120);
    expect(parts).toHaveLength(2);
    expect(parts[0].startsWith('Find the bug.\n\n---\n\n[Part 1/2]\n## File: a.ts')).toBe(true);
    expect(parts[0]).toContain('reply only "OK"');
    expect(parts[1].startsWith('[Part 2/2]\n## File: b.ts')).toBe(true);
    expect(parts[1]).toContain('[All 2 parts sent.');
    expect(parts[1]).not.toContain('Find the bug.');
  });

  it('composes request and body', () => {
    expect(composeHandoff('', 'b')).toBe('b');
  });
});

describe('buildHandoffReadme', () => {
  it('lists files with sizes, the request, and a tree', () => {
    const readme = buildHandoffReadme([{ path: 'src\\a.ts', size: 10 }, { path: 'src/b.ts', size: 2048 }, { path: 'README.md' }], 'Explain this.');
    expect(readme).toContain('## Request\n\nExplain this.');
    expect(readme).toContain('## Files (3)\n\n- src/a.ts (10 B)\n- src/b.ts (2.0 KB)\n- README.md');
    expect(readme).toContain('## Directory structure');
    expect(readme).toContain('a.ts');
  });

  it('omits the request section when empty', () => {
    expect(buildHandoffReadme([{ path: 'a.ts' }], '')).not.toContain('## Request');
  });
});

describe('request templates', () => {
  it('provides an empty default and filled templates', () => {
    expect(requestTemplateText('none')).toBe('');
    expect(requestTemplateText('bug')).toContain('【症状】');
    expect(REQUEST_TEMPLATES.map(t => t.kind)).toEqual(['none', 'bug', 'review', 'design', 'explain']);
    expect(isRequestKind('review')).toBe(true);
    expect(isRequestKind('other')).toBe(false);
  });
});
