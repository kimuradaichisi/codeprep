/*
 * Copyright 2026 CodePrep Contributors
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runImpactCommand } from '../../cli/commands/analysisCommands';
import { handleImpact } from '../tools/analysisTools';
import type { McpContextContainer } from '../composition';

const USE = "import { order } from './index';\norder;\n";
const FOLLOWED: Record<string, Record<string, string>> = {
  'one level': { 'src/index.ts': "export * from './a';\n" },
  'two levels': { 'src/index.ts': "export * from './mid';\n", 'src/mid.ts': "export * from './a';\n" },
  'three levels': {
    'src/index.ts': "export * from './one';\n", 'src/one.ts': "export * from './two';\n", 'src/two.ts': "export * from './a.js';\n",
  },
  'a cycle': { 'src/index.ts': "export * from './mid';\nexport * from './a';\n", 'src/mid.ts': "export * from './index';\n" },
  'a folder index': { 'src/index.ts': "export * from './lib';\n", 'src/lib/index.ts': "export * from '../a';\n" },
};
const NOT_FOLLOWED: Record<string, Record<string, string>> = {
  'the same name from another file': { 'src/index.ts': "export * from './b';\n", 'src/b.ts': 'export const order = 2;\n' },
  'a wrapper that declares the name itself': { 'src/index.ts': "export * from './a';\nexport const order = 3;\n" },
  'a wrapper that re-exports the name from another file': {
    'src/index.ts': "export * from './a';\nexport { order } from './c';\n", 'src/c.ts': 'export const order = 4;\n',
  },
  'a wrapper that does so over several lines': {
    'src/index.ts': "export * from './a';\nexport {\n  order,\n} from './c';\n", 'src/c.ts': 'export const order = 4;\n',
  },
  'a wrapper that renames another export to the name': {
    'src/index.ts': "export * from './a';\nexport { x as order } from './c';\n", 'src/c.ts': 'export const x = 4;\n',
  },
  'a namespace re-export': { 'src/index.ts': "export * as ns from './a';\n" },
  'a folder that holds the file but does not pass it on': {
    'src/index.ts': "export * from './lib';\n", 'src/lib/index.ts': 'export const other = 1;\n',
  },
};

describe('references through export * wrappers (#96)', { timeout: 30000 }, () => {
  let root = '';
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const setUp = (files: Record<string, string>) => {
    for (const [path, content] of Object.entries(files)) write(path, content);
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'codeprep-star-'));
    write('src/a.ts', 'export const order = 1;\n');
    write('src/use.ts', USE);
  });
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  const container = () => createRepositoryContextContainer(root);
  const request = (file = 'src/a.ts') => ({ targetType: 'symbol' as const, target: 'order', file, workspace: root });
  const all = async (file?: string) => {
    const c = container();
    const results = [await c.inspectUseCase.execute(request(file)), await c.relatedUseCase.execute(request(file)), await c.impactUseCase.execute(request(file))];
    return results.map((r) => JSON.stringify(r));
  };
  const impactPaths = async (file?: string) =>
    (await container().impactUseCase.execute(request(file))).impactCandidates.map((c) => c.relativePath);

  it.each(Object.keys(FOLLOWED))('inspect, related and impact follow %s', async (name) => {
    setUp(FOLLOWED[name]!);
    for (const result of await all()) {
      expect(result).toContain('src/use.ts');
      expect(result).toContain('through export *');
    }
    expect(await impactPaths()).not.toContain('src/index.ts');
  });

  it.each(Object.keys(NOT_FOLLOWED))('does not follow %s', async (name) => {
    setUp(NOT_FOLLOWED[name]!);
    expect(await impactPaths()).not.toContain('src/use.ts');
  });

  it('keeps a subpath of a package apart from its root', async () => {
    write('package.json', JSON.stringify({ name: 'lib', exports: { '.': './src/index.ts', './v3': './src/v3/index.ts' } }));
    write('src/index.ts', "export * from './a';\n");
    write('src/v3/index.ts', "export * from './old';\n");
    write('src/v3/old.ts', 'export const order = 3;\n');
    write('app/new.ts', "import { order } from 'lib';\norder;\n");
    write('app/old.ts', "import { order } from 'lib/v3';\norder;\n");
    expect(await impactPaths()).toContain('app/new.ts');
    expect(await impactPaths()).not.toContain('app/old.ts');
    expect(await impactPaths('src/v3/old.ts')).toContain('app/old.ts');
    expect(await impactPaths('src/v3/old.ts')).not.toContain('app/new.ts');
  });

  it('does not take a wrapper that exports the name from elsewhere for one that passes it on', async () => {
    setUp(FOLLOWED['one level']!);
    write('src/c.ts', 'export const order = 4;\n');
    write('src/outer.ts', "export * from './index';\nexport { order } from './c';\n");
    expect(await impactPaths()).not.toContain('src/outer.ts');
    expect(await impactPaths()).toContain('src/use.ts');
  });

  it('lists a script under docs for another name behind export * only when it imports it', async () => {
    write('src/index.ts', "export * from './short';\n");
    write('src/mid.ts', "export * from './a';\n");
    write('src/short.ts', "export { order as o } from './mid';\n");
    write('src/short-use.ts', "import { o } from './index';\no;\n");
    write('docs/letters.ts', 'export const o = 1;\n');
    write('src/loop.ts', 'for (let o = 0; o < 1; o += 1) {}\n');
    const paths = await impactPaths();
    expect(paths).toContain('src/short-use.ts');
    expect(paths).not.toContain('docs/letters.ts');
    expect(paths).not.toContain('src/loop.ts');
  });

  // Each exclusion has a case that must stay listed (QA, first rejection).
  const KEPT: Record<string, Record<string, string>> = {
    'a wrapper that also exports what it imported from the target': {
      'src/index.ts': "import { order } from './a';\nexport * from './a';\nexport { order };\n",
    },
    'a wrapper that re-exports the name from the target itself': {
      'src/index.ts': "export * from './a';\nexport {\n  order,\n} from './a';\n",
    },
    'a wrapper that imports the name from a base folder and exports it': {
      'src/index.ts': "import { order } from 'src/a';\nexport * from './a';\nexport { order };\n",
    },
    'an export * from a base folder': { 'src/index.ts': "export * from 'src/a';\n" },
    'an export * written over two lines': { 'src/index.ts': "export *\nfrom './a';\n" },
    'two packages with the same name': {
      'examples/lib/package.json': '{"name":"lib"}', 'examples/lib/src/index.ts': 'export const other = 1;\n',
      'packages/lib/package.json': '{"name":"lib"}',
      'packages/lib/src/index.ts': "export { order } from '../../../src/a';\n",
      'src/use.ts': "import { order } from 'lib';\norder;\n",
    },
  };

  it.each(Object.entries(KEPT))('keeps the importer behind %s', async (_label, files) => {
    setUp(files);
    expect(await impactPaths()).toContain('src/use.ts');
  });

  it.each([
    ['a list over several lines', "const order = 2;\nexport {\n  order,\n};\n"],
    ['a declaration over several lines', 'export const first = 1,\n  order = 2;\n'],
    ['a destructuring declaration', 'export const { order } = { order: 2 };\n'],
  ])('does not follow a wrapper that exports its own name in %s', async (_label, own) => {
    setUp({ 'src/index.ts': `export * from './a';\n${own}` });
    expect(await impactPaths()).not.toContain('src/use.ts');
  });

  it.each([
    ['a dependency with the name of a file', 'lib', {}],
    ['a folder that only ends like the path', 'rc/a', {}],
    ['a package of the repository with that path as its name', 'src/a', {
      'packages/x/package.json': '{"name":"src/a"}', 'packages/x/index.ts': 'export const other = 1;\n',
    }],
  ])('does not follow export * from %s', async (_label, specifier, files: Record<string, string>) => {
    write('src/lib.ts', 'export const order = 1;\n');
    setUp({ ...files, 'src/index.ts': `export * from '${specifier}';\n` });
    expect(await impactPaths(specifier === 'lib' ? 'src/lib.ts' : undefined)).not.toContain('src/use.ts');
  });

  it('takes a base folder to be one above the wrapper, not the src of another package', async () => {
    setUp({
      'packages/app/src/a.ts': 'export const order = 1;\n', 'packages/web/src/a.ts': 'export const order = 2;\n',
      'packages/web/src/index.ts': "export * from 'src/a';\n",
      'packages/web/src/use.ts': "import { order } from './index';\norder;\n",
    });
    expect(await impactPaths('packages/app/src/a.ts')).not.toContain('packages/web/src/use.ts');
    expect(await impactPaths('packages/web/src/a.ts')).toContain('packages/web/src/use.ts');
  });

  it('takes the nearest base folder that has the file', async () => {
    setUp({
      'packages/web/src/a.ts': 'export const order = 2;\n',
      'packages/web/src/index.ts': "export * from 'src/a';\n",
      'src/use.ts': "import { order } from '../packages/web/src/index';\norder;\n",
    });
    expect(await impactPaths('src/a.ts')).not.toContain('src/use.ts');
    expect(await impactPaths('packages/web/src/a.ts')).toContain('src/use.ts');
  });

  it('does not take a subpath of a dependency for a folder of the repository', async () => {
    setUp({
      'package.json': '{"name":"app","dependencies":{"kit":"1.0.0"}}', 'src/kit/fp.ts': 'export const order = 1;\n',
      'src/index.ts': "export * from 'kit/fp';\n",
    });
    expect(await impactPaths('src/kit/fp.ts')).not.toContain('src/use.ts');
  });

  it('gives the same impact through CLI and MCP', async () => {
    setUp(FOLLOWED['two levels']!);
    const output = join(root, 'impact.out');
    await runImpactCommand({ argv: ['symbol', 'order', '--file', 'src/a.ts'], workspace: root, output, quiet: true }, container);
    const cli = JSON.parse(readFileSync(output, 'utf8')) as { impactCandidates: unknown };
    rmSync(output);
    const mcp = await handleImpact(container() as unknown as McpContextContainer, { target: 'order', targetType: 'symbol', file: 'src/a.ts' });
    expect(mcp).toMatchObject({ impactCandidates: cli.impactCandidates });
    expect(JSON.stringify(cli)).toContain('src/use.ts');
  });
});
