/*
 * Independent verification of Redmine #108 (claude-qa).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERYWHERE, NOWHERE, makeRoot, removeRoot, shown, write } from './qaM8Support';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 30_000 });

let root = '';
beforeEach(() => {
  root = makeRoot('codeprep-qa108-');
  write(root, { 'src/a.ts': 'export const order = 1;\n', 'src/b.ts': 'export const order = 2;\n' });
});
afterEach(() => removeRoot(root));

const ARGS = { targetType: 'symbol', target: 'order', file: 'src/a.ts' } as const;
const use = (from: string, name = 'order') => `import { ${name} } from '${from}';\nexport const used = ${name};\n`;

describe('#108 a name exported by a separate statement is followed', () => {
  it.each([
    ['one line each', "import { order } from './a';\nexport { order };\n", 'order'],
    ['several lines', "import {\n  order,\n} from './a';\nexport {\n  order,\n};\n", 'order'],
    ['renamed on export', "import { order } from './a';\nexport { order as total };\n", 'total'],
    ['renamed on import', "import { order as sum } from './a';\nexport { sum };\n", 'sum'],
    ['type list beside it', "import { order } from './a';\nconst other = 1;\nexport { other, order };\n", 'order'],
  ])('%s', async (_name, index, exported) => {
    write(root, { 'src/index.ts': index, 'src/use.ts': use('./index', exported) });
    expect(await shown(root, ARGS, 'src/use.ts')).toEqual(EVERYWHERE);
    expect(await shown(root, ARGS, 'src/index.ts')).toEqual(EVERYWHERE);
  });

  it('through two such files', async () => {
    write(root, {
      'src/one.ts': "import { order } from './a';\nexport { order };\n",
      'src/two.ts': "import { order } from './one';\nexport { order };\n",
      'src/use.ts': use('./two'),
    });
    expect(await shown(root, ARGS, 'src/use.ts')).toEqual(EVERYWHERE);
  });
});

describe('#108 references that already appeared stay', () => {
  it.each([
    ['direct import', { 'src/use.ts': use('./a') }],
    ['export from', { 'src/index.ts': "export { order } from './a';\n", 'src/use.ts': use('./index') }],
    ['export star', { 'src/index.ts': "export * from './a';\n", 'src/use.ts': use('./index') }],
  ])('%s', async (_name, files) => {
    write(root, files);
    expect(await shown(root, ARGS, 'src/use.ts')).toEqual(EVERYWHERE);
  });
});

describe('#108 another name is not followed', () => {
  it.each([
    ['same name imported from another file', "import { order } from './b';\nexport { order };\n"],
    ['imported but not exported', "import { order } from './a';\nexport const other = order;\n"],
    ['export only in a comment', "import { order } from './a';\n// export { order };\n"],
  ])('%s', async (_name, index) => {
    const name = index.includes('const other') ? 'other' : 'order';
    write(root, { 'src/index.ts': index, 'src/use.ts': use('./index', name) });
    expect(await shown(root, ARGS, 'src/use.ts')).toEqual(NOWHERE);
  });
});
