import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RipgrepClient } from '../RipgrepClient';
import { parseRipgrepJson } from '../RipgrepJsonParser';

let root = '';
const project = () => ({ id: 'p', name: 'P', rootPath: root });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'codeprep-matches-'));
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('a file with very many matching lines', () => {
  it('is read in time proportional to the number of lines', () => {
    const output = Array.from({ length: 80_000 }, (_, i) => JSON.stringify({
      type: 'match', data: { path: { text: 'd.csv' }, line_number: i + 1, lines: { text: 'order\n' } },
    })).join('\n');

    const started = performance.now();
    const [match] = parseRipgrepJson(output);

    expect(performance.now() - started).toBeLessThan(5000);
    expect(match?.excerpts?.at(-1)?.endLine).toBe(1000);
  });

  it('is named once, without its lines, when only the files are asked for', async () => {
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src', 'a.ts'), 'export const order = 1;\n');
    await writeFile(join(root, 'd.csv'), 'order\n'.repeat(1000));
    await writeFile(join(root, 'other.ts'), 'nothing\n');
    await writeFile(join(root, '.env'), 'order\n');

    const { matches, warning } = await new RipgrepClient().search(project(), 'order', 0, 'files');

    expect(warning).toBeUndefined();
    expect(matches).toEqual([{ relativePath: 'd.csv' }, { relativePath: 'src/a.ts' }]);
  });

  it('names the same files with and without the lines', async () => {
    await writeFile(join(root, 'latin1.txt'), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x6f, 0x72, 0x64, 0x65, 0x72, 0x0a]));
    await writeFile(join(root, 'data.bin'), Buffer.from('\0\0 order'));
    await writeFile(join(root, 'late.bin'), Buffer.from(`order\n${'x\n'.repeat(100_000)}\0`));
    await writeFile(join(root, '注文 一覧.md'), 'order');
    const client = new RipgrepClient();
    const names = async (report: 'lines' | 'files') =>
      (await client.search(project(), 'order', 0, report)).matches.map((match) => match.relativePath);

    expect(await names('files')).toEqual(await names('lines'));
  });

  it('reports nothing, without a warning, when no file matches', async () => {
    await writeFile(join(root, 'a.ts'), 'nothing');

    expect(await new RipgrepClient().search(project(), 'order', 0, 'files')).toEqual({ matches: [] });
  });
});
