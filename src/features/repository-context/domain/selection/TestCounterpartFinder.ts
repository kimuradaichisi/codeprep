const TEST_SUFFIX = /\.(test|spec)(\.[^./]+)$/;
const PYTHON_TEST_PREFIX = /^test_(.+)\.py$/;
const UNDERSCORE_TEST_SUFFIX = /^(.+)_test\.(go|py)$/;
const TEST_DIRS = ['__tests__', 'tests', 'test'];

const splitPath = (path: string): Readonly<{ dir: string; base: string }> => {
  const normalized = path.replace(/\\/g, '/');
  const slash = normalized.lastIndexOf('/');
  return slash < 0 ? { dir: '', base: normalized } : { dir: normalized.slice(0, slash), base: normalized.slice(slash + 1) };
};

const stripExtension = (base: string): string => {
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
};

export const isTestFile = (path: string): boolean => {
  const { base } = splitPath(path);
  return TEST_SUFFIX.test(base) || PYTHON_TEST_PREFIX.test(base) || UNDERSCORE_TEST_SUFFIX.test(base);
};

export const testSubjectStem = (path: string): string | undefined => {
  const { base } = splitPath(path);
  const python = PYTHON_TEST_PREFIX.exec(base) ?? UNDERSCORE_TEST_SUFFIX.exec(base);
  if (python) return python[1];
  return TEST_SUFFIX.test(base) ? stripExtension(base.replace(TEST_SUFFIX, '$2')) : undefined;
};

const joinDir = (dir: string, child: string): string => dir ? `${dir}/${child}` : child;

const expectedTestDirs = (dir: string): readonly string[] => {
  const mirrored = dir.startsWith('src/') || dir === 'src'
    ? TEST_DIRS.map(testDir => `${testDir}${dir.slice(3)}`)
    : [];
  return [dir, ...TEST_DIRS.map(testDir => joinDir(dir, testDir)), ...mirrored];
};

export const findTestCounterparts = (path: string, allPaths: readonly string[]): readonly string[] => {
  if (isTestFile(path)) return [];
  const { dir, base } = splitPath(path);
  const stem = stripExtension(base);
  const sameStem = allPaths.filter(candidate => testSubjectStem(candidate) === stem);
  const dirs = expectedTestDirs(dir);
  const nearby = sameStem.filter(candidate => dirs.includes(splitPath(candidate).dir));
  if (nearby.length > 0) return nearby;
  return sameStem.length === 1 ? sameStem : [];
};
