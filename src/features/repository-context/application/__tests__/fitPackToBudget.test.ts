import { describe, expect, it } from 'vitest';
import { fitPackToBudget } from '../context-pack/fitPackToBudget';
import { createContextEntry, type ContextEntry } from '../../domain/context-pack/ContextEntry';
import type { ContextRole } from '../../domain/context-pack/ContextRole';
import { fakeFormatter } from './fakeFormatter';

const entry = (path: string, role: ContextRole): ContextEntry =>
  createContextEntry('p1', path, role, [], [], 50, 'full');

const entries = [entry('a.ts', 'target'), entry('rule.md', 'repositoryRule'), entry('a.test.ts', 'test'), entry('dep.ts', 'dependency')];
const contents = new Map(entries.map((e) => [e.relativePath, 'x'.repeat(400)]));
const fit = (limit: number, list = entries, map: ReadonlyMap<string, string> = contents) =>
  fitPackToBudget({ entries: list, contents: map, limit, formatter: fakeFormatter });
const bytes = (text: string) => new TextEncoder().encode(text).byteLength;
const paths = (list: readonly ContextEntry[]) => list.map((e) => e.relativePath);

describe('fitPackToBudget', () => {
  it('keeps everything and adds nothing within the limit', () => {
    const pack = fit(10_000);
    expect(paths(pack.entries)).toEqual(paths(entries));
    expect(pack.omittedEntries).toEqual([]);
    expect(pack.content).toBe(fakeFormatter.format({ format: 'markdown', files: paths(entries).map((p) => ({ relativePath: p, content: contents.get(p)! })) }));
    expect(pack.budget).toEqual({ bytes: bytes(pack.content), estimatedTokens: Math.ceil(bytes(pack.content) / 4), limit: 10_000, withinLimit: true });
  });

  it('leaves out whole files from the lowest priority and lists them', () => {
    const pack = fit(300);
    expect(paths(pack.entries)).toEqual(['a.ts', 'dep.ts']);
    expect(paths(pack.omittedEntries)).toEqual(['rule.md', 'a.test.ts']);
    expect(pack.content).toContain('## Omitted Files (token limit)');
    expect(pack.content).toContain('- `rule.md` (repositoryRule)');
    expect(pack.content).not.toContain('## File: rule.md');
    expect(pack.content).toContain(`## File: dep.ts\n${'x'.repeat(400)}\n`);
    expect(pack.budget.bytes).toBe(bytes(pack.content));
    expect(pack.budget.withinLimit).toBe(true);
  });

  it('keeps dependencies next to entry points and the other roles in their order', () => {
    const full = fit(10_000).budget.estimatedTokens;
    const first = fit(full - 1);
    expect(paths(first.omittedEntries)).toEqual(['a.test.ts']);
    expect(paths(first.entries)).toEqual(['a.ts', 'rule.md', 'dep.ts']);
    expect(paths(fit(first.budget.estimatedTokens - 1).omittedEntries)).toEqual(['rule.md', 'a.test.ts']);
    expect(paths(fit(10).omittedEntries)).toEqual(['rule.md', 'a.test.ts', 'dep.ts']);
  });

  it('keeps every entry point and says the limit is exceeded', () => {
    const list = [entry('a.ts', 'target'), entry('b.ts', 'target'), entry('dep.ts', 'dependency')];
    const map = new Map(list.map((e) => [e.relativePath, 'y'.repeat(400)]));
    const pack = fit(10, list, map);
    expect(paths(pack.entries)).toEqual(['a.ts', 'b.ts']);
    expect(paths(pack.omittedEntries)).toEqual(['dep.ts']);
    expect(pack.content).toContain('## Token Limit Exceeded');
    expect(pack.content).toContain('y'.repeat(400));
    expect(pack.budget.withinLimit).toBe(false);
    expect(pack.budget.bytes).toBe(bytes(pack.content));
  });

  it('handles an empty pack', () => {
    const pack = fit(100, [], new Map());
    expect(pack).toMatchObject({ entries: [], omittedEntries: [], content: '' });
    expect(pack.budget.estimatedTokens).toBe(0);
  });

  it('counts Japanese text by its UTF-8 size', () => {
    const list = [entry('ja.ts', 'target')];
    const pack = fit(10_000, list, new Map([['ja.ts', '返'.repeat(400)]]));
    expect(pack.budget.estimatedTokens).toBeGreaterThanOrEqual(300);
  });

  it('counts the header', () => {
    const pack = fitPackToBudget({ entries, contents, limit: 10_000, formatter: fakeFormatter, renderHeader: (e) => `files: ${e.length}\n` });
    expect(pack.content.startsWith('files: 4\n')).toBe(true);
    expect(pack.budget.bytes).toBe(bytes(pack.content));
  });

  it('returns the same result for the same input', () => {
    expect(fit(300)).toEqual(fit(300));
  });
});
