import { describe, expect, it } from 'vitest';
import { findTestCounterparts, isTestFile, testSubjectStem } from '../TestCounterpartFinder';

describe('isTestFile / testSubjectStem', () => {
  it.each([
    ['src/foo.test.ts', 'foo'],
    ['src/foo.spec.tsx', 'foo'],
    ['src/__tests__/foo.test.ts', 'foo'],
    ['tests/test_foo.py', 'foo'],
    ['pkg/foo_test.go', 'foo'],
    ['src/foo.service.test.ts', 'foo.service'],
  ])('%s is a test for %s', (path, stem) => {
    expect(isTestFile(path)).toBe(true);
    expect(testSubjectStem(path)).toBe(stem);
  });

  it('does not treat implementation files as tests', () => {
    expect(isTestFile('src/foo.ts')).toBe(false);
    expect(isTestFile('src/testing.ts')).toBe(false);
    expect(testSubjectStem('src/foo.ts')).toBeUndefined();
  });
});

describe('findTestCounterparts', () => {
  const paths = [
    'src/a/foo.ts',
    'src/a/foo.test.ts',
    'src/a/__tests__/foo.spec.ts',
    'src/b/foo.test.ts',
    'src/c/bar.ts',
    'tests/c/bar.test.ts',
    'src/d/solo.ts',
    'other/place/solo.test.ts',
    'src/e/dup.ts',
    'x/dup.test.ts',
    'y/dup.test.ts',
    'app/main.py',
    'app/test_main.py',
  ];

  it('prefers tests next to the file and in __tests__', () => {
    expect(findTestCounterparts('src/a/foo.ts', paths)).toEqual(['src/a/foo.test.ts', 'src/a/__tests__/foo.spec.ts']);
  });

  it('finds mirrored tests under tests/ for files under src/', () => {
    expect(findTestCounterparts('src/c/bar.ts', paths)).toEqual(['tests/c/bar.test.ts']);
  });

  it('falls back to a unique same-name test elsewhere, but not to ambiguous ones', () => {
    expect(findTestCounterparts('src/d/solo.ts', paths)).toEqual(['other/place/solo.test.ts']);
    expect(findTestCounterparts('src/e/dup.ts', paths)).toEqual([]);
  });

  it('supports Python test_ prefixes', () => {
    expect(findTestCounterparts('app/main.py', paths)).toEqual(['app/test_main.py']);
  });

  it('returns nothing for test files or when no tests exist', () => {
    expect(findTestCounterparts('src/a/foo.test.ts', paths)).toEqual([]);
    expect(findTestCounterparts('src/none.ts', paths)).toEqual([]);
    expect(findTestCounterparts('src/a/foo.ts', [])).toEqual([]);
  });
});
