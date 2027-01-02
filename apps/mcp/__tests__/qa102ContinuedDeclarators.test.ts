/*
 * Independent verification of Redmine #102 (claude-qa).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NAMES, lineOf, makeRoot, removeRoot, viaCli, viaMcp, write } from './qaM8Support';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 30_000 });

let root = '';
beforeEach(() => { root = makeRoot('codeprep-qa102-'); });
afterEach(() => removeRoot(root));

const ARGS = { targetType: 'symbol', target: 'total', file: 'src/a.ts' } as const;
const declare = (source: string) => write(root, { 'src/a.ts': source });

describe('#102 a variable on a continuation line is found', () => {
  it.each([
    ['reproduction', 'export const other = 2,\n  total = 1;\n', 2],
    ['third line', 'const a = 1,\n  b = 2,\n  total = 3;\n', 3],
    ['let without value', 'let a,\n  total;\n', 2],
    ['comment between', 'const a = 1, // first\n  // second\n  total = 2;\n', 3],
    ['after a multi-line value', 'const a = {\n    b: 1,\n  },\n  total = 2;\n', 4],
    ['typed', "const a: number = 1,\n  total: string = '';\n", 2],
    ['CRLF', 'export const other = 2,\r\n  total = 1;\r\n', 2],
  ])('%s', async (_name, source, line) => {
    declare(source);
    for (const name of NAMES) {
      expect(lineOf(await viaMcp(root, name, ARGS)), `mcp:${name}`).toBe(line);
      expect(lineOf(await viaCli(root, name, ARGS)), `cli:${name}`).toBe(line);
    }
  });
});

describe('#102 what is not a declaration is still not found', () => {
  it.each([
    ['call arguments', 'const a = f(x,\n  total = 1);\n'],
    ['object property', 'const a = {\n  b,\n  total: 1,\n};\n'],
    ['array element', 'const a = [x,\n  total = 1];\n'],
    ['after the statement ended', 'const a = 1;\ntotal = 2;\n'],
    ['no comma, no semicolon', 'const a = 1\ntotal = 2\n'],
    ['template literal', 'const a = `x,\n  total = 1`;\n'],
    ['block comment', 'const a = 1; /* x,\n  total = 1 */\n'],
    ['comma operator statement', 'f(x),\n  total = 2;\n'],
  ])('%s', async (_name, source) => {
    declare(source);
    for (const name of NAMES) await expect(viaMcp(root, name, ARGS), name).rejects.toThrow(/not found/i);
  });
});
