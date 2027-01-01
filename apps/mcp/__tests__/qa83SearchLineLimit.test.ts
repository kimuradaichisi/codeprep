/*
 * Independent verification of Redmine #83 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

const IMPORT = "import { order as base } from './a';\n";
const DECLARATION = 'export const order = wrap(base);';
const SHIFT_JIS_COMMENT = Buffer.concat([Buffer.from(' // '), Buffer.from([0x92, 0x8d, 0x95, 0xb6])]);

// Each check starts ripgrep and git several times, which is slow on a busy machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let root = '';
const write = (path: string, content: string | Buffer) => writeFileSync(join(root, path), content);
const input = () => ({ targetType: 'symbol' as const, target: 'order', workspace: root });
const impact = () => createRepositoryContextContainer(root).impactUseCase.execute(input());

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa83-'));
  mkdirSync(join(root, 'src'));
  write('src/a.ts', 'export const order = 1;\n');
  write('src/use.ts', "import { order } from './w';\nconsole.log(order);\n");
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('#83 users of a wrapper stay in the impact result', () => {
  it.each([
    ['UTF-8', Buffer.from(' // 注文')],
    ['Shift_JIS', SHIFT_JIS_COMMENT],
    ['Latin-1', Buffer.from([0x20, 0x2f, 0x2f, 0x20, 0xe9])],
  ])('when the declaration line ends with a %s comment', async (_name, comment) => {
    write('src/w.ts', Buffer.concat([Buffer.from(IMPORT + DECLARATION), comment, Buffer.from('\n')]));

    expect((await impact()).impactCandidates.map((c) => c.path)).toEqual(['src/w.ts', 'src/use.ts']);
  });
});

describe('#83 warning about lines left out', () => {
  const truncated = async () => (await impact()).warnings.filter((w) => w.startsWith('SEARCH_LINES_TRUNCATED:')).length;

  it.each([[999, 0], [1000, 0], [1001, 1]])('%i matching lines give %i warning(s)', async (lines, expected) => {
    write('d.csv', '0,order,0\n'.repeat(lines));
    expect(await truncated()).toBe(expected);
  });

  it('is given when only the search for a re-exported alias left lines out', async () => {
    write('src/i.ts', "export { order as total2 } from './a';\n");
    write('d.csv', '0,total2,0\n'.repeat(1500));
    expect(await truncated()).toBe(1);
  });
});
