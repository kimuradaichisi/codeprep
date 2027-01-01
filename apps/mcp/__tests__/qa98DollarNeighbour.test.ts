/*
 * Independent verification of Redmine #98 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { McpContextContainer } from '../composition';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

const COMMANDS = [handleImpact, handleInspect, handleRelated];
let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa98-'));
  mkdirSync(join(root, 'src'));
});
// Git may still be closing in the folder. Only the asynchronous form waits and tries again.
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const write = (path: string, content: string) => writeFileSync(join(root, path), content);
const run = (handle: (typeof COMMANDS)[number], args: Readonly<{ target: string; file?: string }>) =>
  handle(createRepositoryContextContainer(root) as unknown as McpContextContainer, { targetType: 'symbol', ...args } as never);

describe('#98 a name does not resolve to a name with a $', () => {
  it.each([
    ['after it', 'export const order$x = 2;\n'],
    ['at its end', 'export const order$ = 2;\n'],
    ['before it', 'export const $order = 1;\n'],
    ['on both sides', 'export const a$order$b = 1;\n'],
    ['on a later matching line', '// order\nexport function order$x() {}\n'],
    ['as a namespace', 'export namespace order$x {}\n'],
    ['as a local declaration', 'const $order = 1;\n'],
  ])('with the $ %s', async (_where, content) => {
    write('src/a.ts', content);
    for (const handle of COMMANDS) {
      for (const file of [{}, { file: 'src/a.ts' }]) {
        await expect(run(handle, { target: 'order', ...file })).rejects.toThrow(/not found/i);
      }
    }
  });

  it('keeps the real declaration and its users, and drops the users of the other names', async () => {
    write('src/a.ts', 'export const order = 1;\nexport const order$x = 2;\nexport const $order = 3;\n');
    write('src/use.ts', "import { order } from './a';\norder;\n");
    write('src/index.ts', "export { order } from './a';\n");
    write('src/viaIndex.ts', "import { order } from './index';\norder;\n");
    write('src/template.ts', 'const order = 1;\nexport const text = `${order}`;\n');
    write('src/other.ts', "import { order$x, $order } from './a';\norder$x + $order;\n");
    for (const handle of COMMANDS) {
      const text = JSON.stringify(await run(handle, { target: 'order', file: 'src/a.ts' }));
      expect(text).toContain('src/use.ts');
      expect(text).not.toContain('src/other.ts');
    }
    const impact = JSON.stringify(await run(handleImpact, { target: 'order', file: 'src/a.ts' }));
    expect(impact).toContain('src/viaIndex.ts');
    expect(impact).toContain('src/template.ts');
  });

  it.each(['order$x', '$order', 'order'])('still finds %s among its neighbours', async (name) => {
    write('src/a.ts', 'export const order$x = 2;\nexport const $order = 3;\nexport const order = 1;\n');
    const result = (await run(handleImpact, { target: name })) as { target: { location: { startLine: number } } };
    expect(result.target.location.startLine).toBe({ order$x: 1, $order: 2, order: 3 }[name]);
  });
});
