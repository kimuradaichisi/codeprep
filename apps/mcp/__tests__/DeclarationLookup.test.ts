/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

/** A symbol is found by its declaration line, whatever the lines around it say (#95). */
describe('declaration lookup', { timeout: 30000 }, () => {
  let ws: string;
  const source = [
    '// total of the order', 'export const total = 1;', 'export const other = 2;',
    '/** Formats the label. */', 'export const label = 3;',
    'export const $order = 4;', 'export namespace errs {}',
    '// onlyInComment is gone',
    'export /*@__NO_SIDE_EFFECTS__*/ function derived() {}',
  ].join('\r\n');

  beforeAll(async () => {
    ws = await mkdtemp(join(tmpdir(), 'codeprep-decl-'));
    await mkdir(join(ws, 'src'));
    await writeFile(join(ws, 'src/b.ts'), source);
    await writeFile(join(ws, 'src/use.ts'), "import { $order } from './b';\n$order;\n");
  });

  afterAll(async () => {
    await rm(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  const request = (target: string) => ({ targetType: 'symbol' as const, target, file: 'src/b.ts', workspace: ws });
  const factory = () => createRepositoryContextContainer(ws);
  const impact = (target: string) => factory().impactUseCase.execute(request(target));

  it.each([['total', 2], ['other', 3], ['label', 5], ['$order', 6], ['errs', 7], ['derived', 9]] as const)(
    'inspect, related and impact find %s on its declaration line', async (target, line) => {
      const found = { path: 'src/b.ts', location: { startLine: line } };
      expect((await factory().inspectUseCase.execute(request(target))).result.target).toMatchObject(found);
      expect((await factory().relatedUseCase.execute(request(target))).target).toMatchObject(found);
      expect((await impact(target)).target).toMatchObject(found);
    });

  it('lists the file that imports a name with a dollar sign', async () => {
    expect(JSON.stringify(await impact('$order'))).toContain('src/use.ts');
  });

  it('keeps choosing the declaration it chose before over one that a comment hid', async () => {
    await writeFile(join(ws, 'src/c.ts'), 'export const label = 0;\n');
    const result = await factory().impactUseCase.execute({ targetType: 'symbol', target: 'label', workspace: ws });
    expect(result.target.path).toBe('src/c.ts');
  });

  it('does not find a name that only a comment has', async () => {
    await expect(impact('onlyInComment')).rejects.toThrow(/not found/i);
  });
});
