/*
 * Independent verification of Redmine #96 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCliContainer } from '../../cli/composition';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import type { McpContextContainer } from '../composition';
import { handleImpact, handleInspect, handleRelated } from '../tools/analysisTools';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

const HANDLERS = { impact: handleImpact, inspect: handleInspect, related: handleRelated } as const;
type Command = keyof typeof HANDLERS;
const NAMES = Object.keys(HANDLERS) as Command[];
type Files = Readonly<Record<string, string>>;
type Output = Readonly<{
  impactCandidates?: readonly { path: string; evidence?: unknown }[];
  candidates?: readonly { path: string }[];
  result?: { relations: readonly { sourcePath: string; direction: string }[] };
}>;

let root = '';
const write = (files: Files) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa96-'));
  write({ 'src/a.ts': 'export const order = 1;\n' });
});
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const args = { targetType: 'symbol', target: 'order', file: 'src/a.ts' } as const;
const viaMcp = async (name: Command): Promise<Output> =>
  (await HANDLERS[name](createRepositoryContextContainer(root) as unknown as McpContextContainer, args as never)) as Output;
const viaCli = async (name: Command): Promise<Output> => {
  const { impactUseCase, inspectUseCase, relatedUseCase } = createCliContainer(root);
  return (await { impact: impactUseCase, inspect: inspectUseCase, related: relatedUseCase }[name].execute({ ...args })) as unknown as Output;
};
const paths = (out: Output): string[] => [
  ...(out.impactCandidates ?? out.candidates ?? []).map((c) => c.path),
  ...(out.result?.relations ?? []).filter((r) => r.direction === 'incoming').map((r) => r.sourcePath),
];
const shown = async (file: string) => {
  const found: Record<string, boolean> = {};
  for (const name of NAMES) found[name] = paths(await viaMcp(name)).includes(file);
  return found;
};
const EVERYWHERE = { impact: true, inspect: true, related: true };
const NOWHERE = { impact: false, inspect: false, related: false };
const use = (from: string, name = 'order') => `import { ${name} } from '${from}';\nexport const used = ${name};\n`;
const PACKAGE: Files = {
  'package.json': '{ "name": "root", "private": true, "workspaces": ["packages/*"] }\n',
  'packages/lib/package.json': '{ "name": "lib", "main": "./src/index.ts", "exports": { ".": "./src/index.ts", "./v3": "./src/v3/index.ts" } }\n',
};

const FOUND: Readonly<Record<string, Files>> = {
  'one step': { 'src/index.ts': "export * from './a';\n", 'src/use.ts': use('./index') },
  'two steps': { 'src/one.ts': "export * from './a';\n", 'src/index.ts': "export * from './one';\n", 'src/use.ts': use('./index') },
  'three steps': {
    'src/one.ts': "export * from './a';\n", 'src/two.ts': "export * from './one';\n", 'src/index.ts': "export * from './two';\n", 'src/use.ts': use('./index'),
  },
  'a folder import': { 'src/lib/index.ts': "export * from '../a';\n", 'src/use.ts': use('./lib') },
  'a .js ending': { 'src/index.ts': "export * from './a.js';\n", 'src/use.ts': use('./index.js') },
  'many other lines': {
    'src/b.ts': 'export const b = 1;\n', 'src/index.ts': `export * from './b';\n${'// filler\n'.repeat(60)}export  *  from "./a" ; // all\n`, 'src/use.ts': use('./index'),
  },
  'over several lines': { 'src/index.ts': "export *\n  from './a';\n", 'src/use.ts': use('./index') },
  'a named re-export of a star': { 'src/one.ts': "export * from './a';\n", 'src/index.ts': "export { order } from './one';\n", 'src/use.ts': use('./index') },
  'a star of another name': { 'src/one.ts': "export { order as total } from './a';\n", 'src/index.ts': "export * from './one';\n", 'src/use.ts': use('./index', 'total') },
  'barrels in a circle': {
    'src/one.ts': "export * from './two';\nexport * from './a';\n", 'src/two.ts': "export * from './one';\nexport * from './two';\n", 'src/use.ts': use('./two'),
  },
  'over two lines with CRLF': { 'src/index.ts': "export *\r\n  from './a';\r\n", 'src/use.ts': use('./index') },
  'a path from the base folder': { 'src/index.ts': "export * from 'src/a';\n", 'src/use.ts': use('./index') },
  'a workspace package': { ...PACKAGE, 'packages/lib/src/index.ts': "export * from '../../../src/a';\n", 'src/use.ts': use('lib') },
};

// Found before the change, through the barrel's line with the name, and correct: must still be found.
const STILL_FOUND: Readonly<Record<string, Files>> = {
  'the same symbol imported and then exported beside the star': {
    'src/index.ts': "import { order } from './a';\nexport * from './a';\nexport { order };\n", 'src/use.ts': use('./index'),
  },
  'the same, imported by a path from the base folder': {
    'src/index.ts': "import { order } from 'src/a';\nexport * from './a';\nexport { order };\n", 'src/use.ts': use('./index'),
  },
  'a package whose name an example folder has as well': {
    'package.json': '{ "name": "root", "private": true, "workspaces": ["packages/*"] }\n',
    'examples/lib/package.json': '{ "name": "lib", "main": "./src/index.ts" }\n', 'examples/lib/src/index.ts': 'export const other = 1;\n',
    'packages/lib/package.json': '{ "name": "lib", "main": "./src/index.ts" }\n', 'packages/lib/src/index.ts': "export { order } from '../../../src/a';\n",
    'src/use.ts': use('lib'),
  },
};

const KEPT_OUT: Readonly<Record<string, Files>> = {
  'the same name from another file': { 'src/index.ts': "export * from './a';\n", 'src/c.ts': 'export const order = 2;\n', 'src/use.ts': use('./c') },
  'a barrel of another file': { 'src/index.ts': "export * from './a';\n", 'src/c.ts': 'export const order = 2;\n', 'src/other.ts': "export * from './c';\n", 'src/use.ts': use('./other') },
  'a file of the same name in another folder': { 'src/lib/a.ts': 'export const order = 2;\n', 'src/lib/index.ts': "export * from './a';\n", 'src/use.ts': use('./lib') },
  'a barrel that declares the name itself': { 'src/index.ts': "export * from './a';\nexport const order = 2;\n", 'src/use.ts': use('./index') },
  'a barrel that takes the name from elsewhere': { 'src/c.ts': 'export const order = 2;\n', 'src/index.ts': "export * from './a';\nexport { order } from './c';\n", 'src/use.ts': use('./index') },
  'a barrel that exports its own variable in a list over several lines': {
    'src/index.ts': "export * from './a';\nconst order = 2;\nexport {\n  order,\n};\n", 'src/use.ts': use('./index'),
  },
  'a second barrel that declares the name itself': {
    'src/one.ts': "export * from './a';\n", 'src/index.ts': "export * from './one';\nexport function order() {}\n", 'src/use.ts': use('./index'),
  },
  'a base-folder path that a nearer folder has as well': {
    'packages/web/src/a.ts': 'export const order = 2;\n', 'packages/web/src/index.ts': "export * from 'src/a';\n", 'src/use.ts': use('../packages/web/src/index'),
  },
  'a star inside a comment': { 'src/index.ts': "/*\nexport * from './a';\n*/\nexport {};\n", 'src/use.ts': use('./index') },
  'a star inside a string': { 'src/index.ts': "export const text = `\nexport * from './a';\n`;\n", 'src/use.ts': use('./index') },
  'another entry of the same package': {
    ...PACKAGE, 'packages/lib/src/index.ts': "export * from '../../../src/a';\n", 'packages/lib/src/v3/index.ts': 'export const order = 3;\n', 'src/use.ts': use('lib/v3'),
  },
};

describe('#96 users behind export * are found', () => {
  it.each(Object.keys(FOUND))('%s', async (key) => {
    write(FOUND[key]!);
    expect(await shown('src/use.ts')).toEqual(EVERYWHERE);
    for (const name of NAMES) {
      const [cli, mcp] = [await viaCli(name), await viaMcp(name)];
      expect({ ...cli, repository: undefined }).toEqual({ ...mcp, repository: undefined });
    }
  });

  it('the barrel is named in the evidence, and is no result itself', async () => {
    write(FOUND['two steps']!);
    const user = (await viaMcp('impact')).impactCandidates?.find((c) => c.path === 'src/use.ts');
    expect(JSON.stringify(user?.evidence)).toContain('src/index.ts');
    expect(JSON.stringify(user?.evidence)).toContain('src/one.ts');
    for (const barrel of ['src/index.ts', 'src/one.ts']) expect(await shown(barrel)).toEqual(NOWHERE);
  });
});

describe('#96 correct users that were found before stay', () => {
  it.each(Object.keys(STILL_FOUND))('%s', async (key) => {
    write(STILL_FOUND[key]!);
    expect(await shown('src/use.ts')).toEqual(EVERYWHERE);
  });
});

describe('#96 what does not use the symbol stays out', () => {
  it.each(Object.keys(KEPT_OUT))('%s', async (key) => {
    write(KEPT_OUT[key]!);
    expect(await shown('src/use.ts')).toEqual(NOWHERE);
  });

  it('users of an installed package that has the name of the file', async () => {
    write({ 'src/kit.ts': 'export const order = 1;\n', 'src/index.ts': "export * from 'kit';\n", 'src/use.ts': use('./index') });
    write({ 'package.json': '{ "name": "root", "dependencies": { "kit": "^1.0.0" } }\n' });
    const target = { ...args, file: 'src/kit.ts' };
    const found = (await handleImpact(createRepositoryContextContainer(root) as unknown as McpContextContainer, target as never)) as unknown as Output;
    expect(paths(found)).not.toContain('src/use.ts');
  });

  it('a default export, which a star does not pass on', async () => {
    write({ 'src/a.ts': 'const order = 1;\nexport default order;\n', 'src/index.ts': "export * from './a';\n", 'src/use.ts': "import thing from './index';\nthing;\n" });
    expect(await shown('src/use.ts')).toEqual(NOWHERE);
  });
});
