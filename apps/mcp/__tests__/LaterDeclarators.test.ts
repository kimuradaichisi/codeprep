/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { findDeclarationLines } from '../../../src/features/repository-context/application/analysis/declarationLines';

const declares = (content: string) => findDeclarationLines([{ startLine: 1, content }], 'total', false).length > 0;

/** A variable that is not the first of its statement is declared too (#101). */
describe('later variables of one statement', { timeout: 30000 }, () => {
  let ws: string;

  beforeAll(async () => {
    ws = await mkdtemp(join(tmpdir(), 'codeprep-later-'));
    await writeFile(join(ws, 'a.ts'), 'export const other = 2, total = 1;\n');
  });

  afterAll(async () => {
    await rm(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it.each(['inspectUseCase', 'relatedUseCase', 'impactUseCase'] as const)('%s finds it', async (useCase) => {
    const request = { targetType: 'symbol' as const, target: 'total', file: 'a.ts', workspace: ws };
    const result = await createRepositoryContextContainer(ws)[useCase].execute(request);
    expect(JSON.stringify(result)).toContain('"startLine":1');
  });

  it.each([
    'export const other = 2, total = 1;', 'let a, total;', 'var a = 1, total: number = 2;',
    'const a = f(x, y), b = [1, 2], total = 3;', 'const a = new Map<string, number>(), total = 1;',
    "const a = ',', total = 1;", 'const a = /[,;]/, total = 1;', 'const a = x => x, total = 1;',
    'export declare const a: A, total: B;',
  ])('reads %s', (line) => {
    expect(declares(line)).toBe(true);
  });

  it.each([
    'const a = f(x, total = 1);', 'const a = { b, total };', 'const a = [b, total];',
    "const a = 'x, total = 1';", 'const a = 1; // , total = 2', 'const a = 1 /* , total = 2 */;',
    'const a = `${b}, total`;', 'const a: Map<string, total> = m;', 'const a = 1; b, total = 2;',
    'const a = 1, totals = 2;', 'const a = 1, total$ = 2;', 'for (const a of b) c(a, total);',
    'const a = 1, total => 2', 'run(a, total = 1);',
  ])('does not read %s', (line) => {
    expect(declares(line)).toBe(false);
  });

  // A bundle can hold megabytes on one line, which the patterns here cannot be run on.
  it('leaves a very long line alone instead of failing', () => {
    expect(declares(`var wasm="${'A'.repeat(9_000_000)}", total = 1;`)).toBe(false);
    expect(declares(`const a = 1,${' '.repeat(100_000)}/, total = 1;`)).toBe(false);
  });

  it('keeps choosing a declaration that was found before', () => {
    const excerpts = [{ startLine: 1, content: 'export const a = 1, total = 2;' }, { startLine: 9, content: '  const total = 3;' }];
    const [later, first] = findDeclarationLines(excerpts, 'total', false);
    expect(first!.score).toBeGreaterThan(later!.score);
  });
});
