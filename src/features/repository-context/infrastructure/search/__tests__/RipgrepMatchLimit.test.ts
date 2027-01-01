import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toPublicWarnings } from '../../../application/contract/searchWarnings';
import { RipgrepClient } from '../RipgrepClient';

let root = '';
const project = () => ({ id: 'p', name: 'P', rootPath: root });
const search = (contextLines = 0, report?: 'lines' | 'files') =>
  new RipgrepClient().search(project(), 'order', contextLines, report);
const lineCount = (excerpts: readonly { startLine: number; endLine: number }[] = []) =>
  excerpts.reduce((sum, e) => sum + e.endLine - e.startLine + 1, 0);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'codeprep-limit-'));
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('the limit on matching lines of one file', () => {
  it.each([
    [999, 999, false],
    [1000, 1000, false],
    [1001, 1000, true],
    [3000, 1000, true],
  ])('%i matching lines: keeps %i, warns %s', async (written, kept, cut) => {
    await writeFile(join(root, 'd.csv'), 'order\n'.repeat(written));

    const { matches, warning } = await search();

    expect(lineCount(matches[0]?.excerpts)).toBe(kept);
    expect(matches[0]?.truncated).toBe(cut ? true : undefined);
    expect(warning?.kind).toBe(cut ? 'matchLimit' : undefined);
  });

  it('counts matching lines, not the context around them', async () => {
    await writeFile(join(root, 'd.csv'), 'order\nbetween\n'.repeat(1000));

    const { matches, warning } = await search(1);

    expect(warning).toBeUndefined();
    expect(lineCount(matches[0]?.excerpts)).toBe(2000);
  });

  it('names how many files were cut, with a stable code', async () => {
    await writeFile(join(root, 'a.csv'), 'order\n'.repeat(1500));
    await writeFile(join(root, 'b.csv'), 'order\n'.repeat(1500));
    await writeFile(join(root, 'c.ts'), 'order\n');

    const { warning } = await search();

    expect(toPublicWarnings([warning!])[0]).toMatch(/^SEARCH_LINES_TRUNCATED: .*2 file\(s\), such as a\.csv\./);
  });

  it('says nothing about excluded files, or when only file names are asked for', async () => {
    await writeFile(join(root, '.env'), 'order\n'.repeat(1500));
    expect((await search()).warning).toBeUndefined();
    await writeFile(join(root, 'd.csv'), 'order\n'.repeat(1500));
    expect((await search(0, 'files')).warning).toBeUndefined();
  });
});
