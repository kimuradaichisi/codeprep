/*
 * Additional verification of Redmine #98 (claude-qa): other kinds, extensions and languages.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa98b-'));
  mkdirSync(join(root, 'src'));
});
// Git may still be closing in the folder. Only the asynchronous form waits and tries again.
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const write = (path: string, content: string) => writeFileSync(join(root, path), content);
const impact = (target: string, file?: string) =>
  createRepositoryContextContainer(root).impactUseCase.execute({ targetType: 'symbol', target, file, limit: 100 });
const paths = async (target: string, file: string) => (await impact(target, file)).impactCandidates.map((c) => c.path).sort();

describe('#98 other declarations that only share the start of the name', () => {
  it.each([
    ['a.tsx', 'export default function total$() { return null; }\n'],
    ['a.js', 'export class total$Box {}\n'],
    ['a.mjs', 'export async function $total() {}\n'],
    ['a.cjs', 'let total$ = 1;\n'],
    ['a.mts', 'export interface total$ {}\n'],
    ['a.ts', 'export type $total = number;\n'],
    ['a.cts', 'export enum total$$ { a }\n'],
  ])('is not found in %s', async (name, content) => {
    write(`src/${name}`, content);
    await expect(impact('total')).rejects.toThrow(/not found/i);
  });
});

describe('#98 users', () => {
  it('leaves out a file that only uses the other name as a property', async () => {
    write('src/a.ts', 'export const total = 1;\n');
    write('src/use.ts', "import { total } from './a';\ntotal;\n");
    write('src/prop.ts', 'export const read = (o: { total$: number; $total: number }) => o.total$ + o.$total;\n');
    const found = await paths('total', 'src/a.ts');
    expect(found).toContain('src/use.ts');
    expect(found).not.toContain('src/prop.ts');
  });

  it('keeps the uses next to a template, a spread and a call', async () => {
    write('src/a.ts', 'export const total = () => 1;\n');
    write('src/one.ts', "import { total } from './a';\nexport const s = `$${total()}`;\n");
    write('src/two.ts', "import { total } from './a';\nexport const l = [...[total]];\n");
    write('src/three.ts', "import {total} from './a';\ntotal?.();\n");
    expect(await paths('total', 'src/a.ts')).toEqual(['src/one.ts', 'src/three.ts', 'src/two.ts']);
  });
});

describe('#98 both names on one line', () => {
  it('finds the declaration and the users', async () => {
    write('src/a.ts', 'export const total$ = 2;\nexport const total = 1, $total = 3;\n');
    write('src/index.ts', "export { total$, total } from './a';\n");
    write('src/use.ts', "import { $total, total$, total } from './index';\ntotal;\n");
    write('src/only.ts', "import { total$ } from './index';\ntotal$;\n");
    const found = await paths('total', 'src/a.ts');
    expect(found).toEqual(expect.arrayContaining(['src/index.ts', 'src/use.ts']));
    expect(found).not.toContain('src/only.ts');
  });
});

// The result for other languages and documents must be what it was; printed to compare the versions.
describe('#98 other languages and documents', () => {
  it('prints what is found around a $ outside JavaScript', async () => {
    write('src/a.py', 'def total():\n    return 1\n');
    write('src/run.sh', 'total=1\necho $total\n');
    write('src/guide.md', 'Use `$total` for the sum.\n');
    write('src/b.php', '<?php\n$total = 1;\n');
    const found = await paths('total', 'src/a.py');
    process.stdout.write(`QA98OTHER ${JSON.stringify(found)}\n`);
    expect(found.length).toBeGreaterThan(0);
  });
});
