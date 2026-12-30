import { describe, expect, it } from 'vitest';

import { parseCommitPaths } from '../GitHistoryReader';

describe('parseCommitPaths', () => {
  it('returns unique paths relative to the opened folder', () => {
    expect(parseCommitPaths('tag v1\n\x01\0\npkg/src/a.ts\0pkg/README.md\0outside.ts\0\x01\0\npkg/src/a.ts\0', 'pkg/')).toEqual([
      'src/a.ts',
      'README.md',
    ]);
  });
});
