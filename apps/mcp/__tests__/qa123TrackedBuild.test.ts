/*
 * Independent verification of Redmine #123 (claude-qa).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERYWHERE, NAMES, git, makeRoot, removeRoot, shown, viaCli, viaMcp, write, type Args } from './qaM8Support';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 30_000 });

const SOURCE = 'export const appendExport = 1;\n';
const use = (from: string) => `import { appendExport } from '${from}';\nexport const used = appendExport;\n`;
const symbol = (file?: string): Args => ({ targetType: 'symbol', target: 'appendExport', ...(file ? { file } : {}) });
const fileTarget = (target: string): Args => ({ targetType: 'file', target });

let root = '';
beforeEach(() => { root = makeRoot('codeprep-qa123-'); });
afterEach(() => removeRoot(root));

const commit = () => { git(root, 'add', '-A', '-f'); git(root, 'commit', '-qm', 'c'); };
const rejectsAll = async (args: Args) => {
  for (const name of NAMES) {
    await expect(viaMcp(root, name, args), `mcp:${name}`).rejects.toThrow(/not found/i);
    await expect(viaCli(root, name, args), `cli:${name}`).rejects.toThrow(/not found/i);
  }
};

describe('#123 a tracked file in a build folder can be examined', () => {
  it.each([
    ['top level', 'build/dts-plugins.ts', '../build/dts-plugins'],
    ['nested', 'packages/x/build/plugin.ts', '../packages/x/build/plugin'],
    ['name outside ASCII', 'build/集計.ts', '../build/集計'],
  ])('%s', async (_name, path, specifier) => {
    git(root, 'init', '-q');
    write(root, { [path]: SOURCE, 'src/use.ts': use(specifier) });
    commit();
    for (const args of [symbol(path), symbol(), fileTarget(path)]) {
      expect(await shown(root, args, 'src/use.ts'), JSON.stringify(args)).toEqual(EVERYWHERE);
    }
  });

  it('a tracked file in build that refers to another is returned', async () => {
    git(root, 'init', '-q');
    write(root, { 'src/a.ts': SOURCE, 'build/use.ts': use('../src/a') });
    commit();
    expect(await shown(root, symbol('src/a.ts'), 'build/use.ts')).toEqual(EVERYWHERE);
  });

  it('when the analyzed folder is below the repository root', async () => {
    git(root, 'init', '-q');
    write(root, { 'app/build/plugin.ts': SOURCE, 'app/src/use.ts': use('../build/plugin') });
    commit();
    const app = `${root}/app`;
    expect(await shown(app, symbol('build/plugin.ts'), 'src/use.ts')).toEqual(EVERYWHERE);
  });
});

describe('#123 build output that git does not track stays out', () => {
  it('beside a tracked file in the same folder', async () => {
    git(root, 'init', '-q');
    write(root, { 'build/plugin.ts': SOURCE, 'src/use.ts': use('../build/plugin') });
    commit();
    write(root, { 'build/output.ts': use('./plugin') });
    const found = await shown(root, symbol('build/plugin.ts'), 'build/output.ts');
    expect(Object.values(found)).not.toContain(true);
    await rejectsAll(fileTarget('build/output.ts'));
  });

  it('in a repository where nothing under build is tracked', async () => {
    git(root, 'init', '-q');
    write(root, { 'src/a.ts': 'export const other = 1;\n' });
    commit();
    write(root, { 'build/out.ts': SOURCE });
    await rejectsAll(symbol('build/out.ts'));
    await rejectsAll(symbol());
    await rejectsAll(fileTarget('build/out.ts'));
  });
});

describe('#123 a folder without git behaves as before', () => {
  it('leaves build out', async () => {
    write(root, { 'build/plugin.ts': SOURCE, 'src/a.ts': 'export const other = 1;\n' });
    await rejectsAll(symbol('build/plugin.ts'));
    await rejectsAll(symbol());
    await rejectsAll(fileTarget('build/plugin.ts'));
  });
});
