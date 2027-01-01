/*
 * Independent verification of Redmine #101 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCliContainer } from '../../cli/composition';
import { createMcpContainer } from '../composition';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa101-'));
  mkdirSync(join(root, 'src'));
});
// Git may still be closing in the folder. Only the asynchronous form waits and tries again.
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const declare = (line: string) => writeFileSync(join(root, 'src', 'a.ts'), `import { f, x, b, z } from './z';\n${line}\n`);
const ARGS = { targetType: 'symbol', target: 'total', file: 'src/a.ts' } as const;
const HANDLERS = { impact: handleImpact, inspect: handleInspect, related: handleRelated } as const;
type Located = { target?: { location?: { startLine: number } }; result?: Located };
const lineOf = (result: unknown) => {
  const { target, result: inner } = result as Located;
  return (target ?? inner?.target)?.location?.startLine;
};

describe('#101 a later variable of one statement is found', () => {
  it.each([
    'export const other = 2, total = 1;',
    'let a = 1, c = 2, total = 3;',
    'var a, total;',
    "const a: number = 1, total: string = '';",
    'const a = f(1, 2), total = 1;',
    'const a = [1, 2], total = [3, 4];',
    'const a = { b, c: 1 }, total = 1;',
    "const a = ',', total = 1;",
    'const a = (p: number, q: number) => p + q, total = 1;',
    'const a = new Map<string, number>(), total = 1;',
    'const a = 1 /* first, */, total = 1;',
    'export const total$ = 2, total = 1;',
  ])('%s', async (line) => {
    declare(line);
    const mcp = await Promise.all(Object.values(HANDLERS).map(async (handle) => lineOf(await handle(createMcpContainer(root), ARGS))));
    expect(mcp).toEqual([2, 2, 2]);
    expect(lineOf(await createCliContainer(root).impactUseCase.execute(ARGS))).toBe(2);
  });
});

describe('#101 what is not a declaration is not found', () => {
  it.each([
    'const a = f(x, total = 1);',
    'const a = { b, total };',
    'const a = { b, total: 1 };',
    'const a = [x, total];',
    'const a = (x, total = 1);',
    'const a = (p = 1, total = 2) => p;',
    'const a: { b: number, total: number } = z;',
    'const a = f<x, total>(1);',
    "const a = 'x, total = 1';",
    'const a = "it\'s, total = 1";',
    'const a = `x, total = 1`;',
    'const a = `${f(x, `y`)}, total = 1`;',
    'const a = /x, total = 1/;',
    'const a = 1; // b, total = 1',
    'const a = 1 /* , total = 1 */;',
    'const a = 1; f(x), total = 2;',
    'const other = 2, total$ = 1;',
  ])('%s', async (line) => {
    declare(line);
    for (const handle of Object.values(HANDLERS)) await expect(handle(createMcpContainer(root), ARGS)).rejects.toThrow(/not found/i);
  });
});

describe('#101 a very long line', () => {
  it('in another file does not make the command fail', async () => {
    declare('export const total = 1;');
    writeFileSync(join(root, 'src', 'use.ts'), "import { total } from './a';\ntotal;\n");
    // As in a bundle that embeds a binary: one string of 8 MB and a use of the name on the same line.
    writeFileSync(join(root, 'src', 'bundle.js'), `var wasm="${'AGFzbQEA'.repeat(1024 * 1024)}",init=function(){return total};\n`);
    for (const handle of Object.values(HANDLERS)) expect(JSON.stringify(await handle(createMcpContainer(root), ARGS))).toContain('src/use.ts');
  });
});
