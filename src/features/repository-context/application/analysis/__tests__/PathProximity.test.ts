/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, expect, it } from 'vitest';
import { compareByProximity, sharedDirectoryDepth } from '../pathProximity';
import { takeNearestFiles } from '../relationPriority';

describe('path proximity', () => {
  it('counts the shared leading directories with either separator', () => {
    expect(sharedDirectoryDepth('src/a/b/t.ts', 'src/a/b/x.ts')).toBe(3);
    expect(sharedDirectoryDepth('src\\a\\b\\t.ts', 'src/a/c/x.ts')).toBe(2);
    expect(sharedDirectoryDepth('src/a/t.ts', 'src\\a\\deep\\x.ts')).toBe(2);
    expect(sharedDirectoryDepth('src/a/t.ts', 'apps/a/x.ts')).toBe(0);
    expect(sharedDirectoryDepth('t.ts', 'src/x.ts')).toBe(0);
  });

  it('orders nearer files first and ties by code point', () => {
    const sorted = ['apps/z.ts', 'src/b/y.ts', 'src/a/y.ts', 'src/a/Z.ts'].sort(compareByProximity('src/a/t.ts'));

    expect(sorted).toEqual(['src/a/Z.ts', 'src/a/y.ts', 'src/b/y.ts', 'apps/z.ts']);
  });

  it('keeps every entry of the nearest files', () => {
    const items = [{ path: 'apps/x.ts' }, { path: 'src/y.ts' }, { path: 'src/y.ts' }, { path: 'src/z.ts' }];

    expect(takeNearestFiles(items, 'src/t.ts', 2)).toEqual(items.slice(1));
  });
});
