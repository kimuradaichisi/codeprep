/*
 * Independent verification of Redmine #95 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { McpContextContainer } from '../composition';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';

// Each check starts ripgrep and git several times, which is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

type Target = { path: string; location?: { startLine: number } };
type Args = { targetType: 'symbol'; target: string; file?: string };

const COMMANDS = [handleImpact, handleInspect, handleRelated];

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa95-'));
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const run = async (handle: (typeof COMMANDS)[number], args: Args) => {
  const container = createRepositoryContextContainer(root) as unknown as McpContextContainer;
  // inspect nests its target under `result`; impact and related do not.
  const response = (await handle(container, args as never)) as { target?: Target; result?: { target: Target } };
  return { ...response, target: (response.target ?? response.result?.target) as Target };
};

/** Every command, with and without the declaring file, names the declaration line. */
const expectDeclaration = async (target: string, file: string, line: number) => {
  for (const handle of COMMANDS) {
    for (const args of [{ file }, {}]) {
      const result = await run(handle, { targetType: 'symbol', target, ...args });
      expect([result.target.path, result.target.location?.startLine]).toEqual([file, line]);
    }
  }
};

const JSDOC = ['/**', ' * label: formats the label.', ' * See label for details.', ' */'];

const DECLARATIONS: ReadonlyArray<readonly [string, string, readonly string[], number]> = [
  ['a comment that names it', 'total', ['// total of the order', 'export const total = 1;', 'export const other = 2;'], 2],
  ['one-line JSDoc', 'label', ['/** Formats the label. */', 'export const label = 1;'], 2],
  ['multi-line JSDoc', 'label', [...JSDOC, 'export function label() {}'], 5],
  ['several comment lines', 'total', ['const a = 1;', '// total', '// total', '', '// total', 'export const total = a;'], 6],
  ['a leading $', '$order', ['export const $order = 1;'], 1],
  ['a trailing $', 'order$', ['export const order$ = 1;'], 1],
  ['a $ in the middle', 'a$b', ['export function a$b() {}'], 1],
  ['only $', '$', ['export const $ = 1;'], 1],
  ['a $ type with a comment', '$ZodThing', ['// $ZodThing', 'export interface $ZodThing {}'], 2],
  ['a namespace', 'errs', ['export namespace errs {', '  export const a = 1;', '}'], 1],
  ['a namespace after a comment', 'errs', ['// errs', 'export declare namespace errs {}'], 2],
  ['a neighbour without the name', 'other', ['// total of the order', 'export const total = 1;', 'export const other = 2;'], 3],
];

describe.each(['\n', '\r\n'])('#95 declarations are found (line end %j)', (eol) => {
  it.each(DECLARATIONS)('with %s', async (_name, target, lines, line) => {
    write('src/b.ts', lines.join(eol) + eol);
    await expectDeclaration(target, 'src/b.ts', line);
  });
});

describe('#95 other places and users', () => {
  it('finds a declaration in a test file', async () => {
    write('src/__tests__/helper.test.ts', '// fixture\nexport const fixture = 1;\n');
    await expectDeclaration('fixture', 'src/__tests__/helper.test.ts', 2);
  });

  it.each(['$order', 'order$', 'a$b'])('lists the file that imports %s', async (name) => {
    write('src/a.ts', `export const ${name} = 1;\n`);
    write('src/use.ts', `import { ${name} } from './a';\n${name};\n`);
    for (const handle of [handleImpact, handleRelated, handleInspect]) {
      const result = await run(handle, { targetType: 'symbol', target: name, file: 'src/a.ts' });
      expect(JSON.stringify(result)).toContain('src/use.ts');
    }
  });

  it('follows a re-export of a $ name', async () => {
    write('src/a.ts', 'export const $order = 1;\n');
    write('src/index.ts', "// $order barrel\nexport { $order } from './a';\n");
    write('src/use.ts', "import { $order } from './index';\n$order;\n");
    const result = await run(handleImpact, { targetType: 'symbol', target: '$order', file: 'src/a.ts' });
    expect(JSON.stringify(result)).toContain('src/use.ts');
  });

  // `order` also matching `order$x` is older behaviour of names without `$`, so it is not checked here.
  it('does not take a longer name for a $ name', async () => {
    write('src/a.ts', 'export const $order = 1;\nexport const order$x = 2;\n');
    await expect(run(handleInspect, { targetType: 'symbol', target: 'order$' })).rejects.toThrow();
  });
});

describe('#95 what stays', () => {
  it.each([
    ['a line comment', '// export const ghost = 1;\nexport const real = 2;\n'],
    ['a block comment', '/*\n * ghost\n */\nexport const real = 2;\n'],
  ])('does not find a name that only %s has', async (_name, content) => {
    write('src/a.ts', content);
    for (const handle of COMMANDS) {
      await expect(run(handle, { targetType: 'symbol', target: 'ghost' })).rejects.toThrow(/not found/i);
    }
  });

  const BARE = 'export const twice = 2;\n';
  const COMMENTED = '// twice\nexport const twice = 1;\n';

  it.each([
    ['src/a.ts', 'src/b.ts'],
    ['src/b.ts', 'src/a.ts'],
  ])('keeps choosing the bare declaration (%s) over the commented one', async (bare, commented) => {
    write(bare, BARE);
    write(commented, COMMENTED);
    for (const handle of COMMANDS) {
      const result = await run(handle, { targetType: 'symbol', target: 'twice' });
      expect(result.target.path).toBe(bare);
    }
  });

  it.each([
    ['both bare', BARE],
    ['both commented', COMMENTED],
  ])('reports two declaring files as ambiguous: %s', async (_name, content) => {
    write('src/a.ts', content);
    write('src/b.ts', content);
    for (const handle of COMMANDS) {
      await expect(run(handle, { targetType: 'symbol', target: 'twice' })).rejects.toMatchObject({ code: 'AMBIGUOUS_SYMBOL' });
    }
  });
});
