import { describe, expect, it } from 'vitest';
import { DependencyScanner } from '../DependencyScanner';
import { resolveImportPaths } from '../resolveImportPaths';

const files = [
  'index.ts', 'lib.ts', 'src/a.ts', 'src/b.ts', 'src/view.tsx', 'src/order.service.ts', 'src/types.d.ts',
  'src/data.json', 'src/policy/index.ts', 'src/out.js', 'src/out.ts', 'src/esm.mts', 'src/old.cts', 'src/legacy.js',
];
const scan = (content: string, from = 'src/a.ts') => new DependencyScanner().findDependencies(from, content, '/root', files);
const resolve = (specifier: string, from = 'src/a.ts') => resolveImportPaths(from, [specifier], files);

describe('resolveImportPaths', () => {
  it.each([
    ['./b', 'src/b.ts'],
    ['./view', 'src/view.tsx'],
    ['./order.service', 'src/order.service.ts'],
    ['./types', 'src/types.d.ts'],
    ['./data.json', 'src/data.json'],
    ['./legacy', 'src/legacy.js'],
  ])('completes the extension of %s', (specifier, expected) => {
    expect(resolve(specifier)).toEqual([expected]);
  });

  it.each([['./policy', 'src/policy/index.ts'], ['./policy/', 'src/policy/index.ts'], ['..', 'index.ts']])(
    'resolves the directory %s to its index file',
    (specifier, expected) => {
      expect(resolve(specifier)).toEqual([expected]);
    }
  );

  it.each([['./b.js', 'src/b.ts'], ['./view.jsx', 'src/view.tsx'], ['./esm.mjs', 'src/esm.mts'], ['./old.cjs', 'src/old.cts']])(
    'maps the output extension of %s to the source file',
    (specifier, expected) => {
      expect(resolve(specifier)).toEqual([expected]);
    }
  );

  it('prefers the source in TypeScript and the written file in JavaScript', () => {
    expect(resolve('./out.js')).toEqual(['src/out.ts']);
    expect(resolve('./out.js', 'src/legacy.js')).toEqual(['src/out.js']);
  });

  it('lists nothing for a missing file or a path outside the repository', () => {
    expect(resolve('./missing')).toEqual([]);
    expect(resolve('../../lib')).toEqual([]);
    expect(resolveImportPaths('a.ts', ['../lib'], ['lib.ts'])).toEqual([]);
  });

  it('never returns the importing file or the same file twice', () => {
    expect(resolveImportPaths('src/a.ts', ['./a', './b', './b.js', './b.ts'], files)).toEqual(['src/b.ts']);
  });

  it('treats backslashes and slashes as the same path and returns the listed form', () => {
    expect(resolveImportPaths('src\\a.ts', ['./b'], files)).toEqual(['src/b.ts']);
    expect(resolveImportPaths('src/a.ts', ['./b', './a'], ['src\\a.ts', 'src\\b.ts'])).toEqual(['src\\b.ts']);
  });

  it('accepts an importing file written in another letter case', () => {
    expect(resolve('./b', 'SRC/A.ts')).toEqual(['src/b.ts']);
  });

  it('returns nothing for an empty file list', () => {
    expect(resolveImportPaths('src/a.ts', ['./b'], [])).toEqual([]);
  });
});

describe('DependencyScanner with a file list', () => {
  it('ignores packages, aliases and dot names that are not relative', async () => {
    const content = "import x from 'lodash';\nimport y from '@/b';\nimport z from '.hidden';\nimport { b } from './b';";
    expect(await scan(content)).toEqual(['src/b.ts']);
  });

  it('reads re-exports, side-effect imports and the bare directory', async () => {
    const content = "export * from './b';\nimport './view';\nimport { root } from '.';";
    expect(await scan(content, 'src/policy/x.ts')).toEqual(['src/policy/index.ts']);
    expect(await scan(content)).toEqual(['src/b.ts', 'src/view.tsx']);
  });
});
