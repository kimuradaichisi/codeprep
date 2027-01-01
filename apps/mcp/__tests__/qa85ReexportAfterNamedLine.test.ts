/*
 * Independent verification of Redmine #85 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

// Each check starts ripgrep and git several times, which is slow on a busy machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let root = '';
const write = (path: string, content: string) => writeFileSync(join(root, path), content);
const impactPaths = async () => {
  const input = { targetType: 'symbol' as const, target: 'order', file: 'src/a.ts', workspace: root };
  const result = await createRepositoryContextContainer(root).impactUseCase.execute(input);
  return result.impactCandidates.map((c) => c.path).sort();
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa85-'));
  mkdirSync(join(root, 'src'));
  write('src/a.ts', 'export const order = 1;\n');
  write('src/use.ts', "import { order } from './index';\norder;\n");
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('#85 users behind a re-export are in the impact result', () => {
  it.each([
    ['without a comment', "export { order } from './a';\n"],
    ['after one comment line', "// order barrel\nexport { order } from './a';\n"],
    ['after several matching lines', "// order\n// order\n// order\nexport { order } from './a';\n"],
    ['with CRLF line ends', "// order barrel\r\nexport { order } from './a';\r\n"],
    ['after an import of the name', "import { order as o } from './a';\nexport { order } from './a';\n"],
  ])('%s', async (_name, barrel) => {
    write('src/index.ts', barrel);
    expect(await impactPaths()).toEqual(['src/index.ts', 'src/use.ts']);
  });

  // The barrel itself is missing here for another reason, which is outside #85.
  it('after a re-export of another file', async () => {
    write('src/index.ts', "export { order as b } from './b';\nexport { order } from './a';\n");
    expect(await impactPaths()).toContain('src/use.ts');
  });

  it('keeps a file that re-exports an alias after a comment line', async () => {
    write('src/index.ts', "// order barrel\nexport { order as total } from './a';\n");
    write('src/use.ts', "import { total } from './index';\ntotal;\n");
    expect(await impactPaths()).toContain('src/index.ts');
  });

  it('does not add users of a file that only mentions the re-export in a comment', async () => {
    write('src/index.ts', "// order\n// export { order } from './a';\nexport const order = 2;\n");
    expect(await impactPaths()).not.toContain('src/use.ts');
  });
});
