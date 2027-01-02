/*
 * Independent verification of Redmine #125 (claude-qa). Needs ripgrep.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { RipgrepClient } from '../../../src/features/repository-context/infrastructure/search/RipgrepClient';
import type { McpContextContainer } from '../composition';
import { handlePrepareContext } from '../tools/prepareContextTool';
import { makeRoot, removeRoot, write } from './qaM8Support';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 30_000 });

type Output = { candidates: { path: string }[]; warnings: string[] };

let root = '';
beforeEach(() => { root = makeRoot('codeprep-qa125-'); });
afterEach(() => removeRoot(root));

const prepare = async (task: string) =>
  (await handlePrepareContext(createRepositoryContextContainer(root) as unknown as McpContextContainer, { task })) as unknown as Output;
const paths = (out: Output) => out.candidates.map((c) => c.path);
const failures = (out: Output) => out.warnings.filter((w) => w.startsWith('RIPGREP_FAILED'));

describe('#125 a term with pattern characters is searched as written', () => {
  it.each([
    '/posts/:id{[0-9]+}', 'zz(qq', 'zz)qq', 'zz[qq', 'zz{2,1}qq', '*zzqq', '+zzqq', 'zz\\qq', 'zz\\', '^zz|qq$', '(?<=zz)qq',
  ])('%s does not fail and finds the file', async (literal) => {
    write(root, { 'src/alpha.ts': `export const x = '${literal}';\n` });
    const out = await prepare(`Handle "${literal}" correctly`);
    expect(failures(out)).toEqual([]);
    expect(paths(out)).toContain('src/alpha.ts');
  });

  it('does not match what only the pattern would match', async () => {
    write(root, { 'src/alpha.ts': "export const x = '=.+=';\n", 'src/beta.ts': "export const y = '=123=';\n" });
    const out = await prepare('"=.+="');
    expect(paths(out)).toContain('src/alpha.ts');
    expect(paths(out)).not.toContain('src/beta.ts');
  });
});

describe('#125 searches that are patterns stay patterns', () => {
  it('finds a declaration of a term', async () => {
    write(root, { 'src/alpha.ts': 'export class   zebraWidget {}\n' });
    const out = await prepare('fix zebraWidget');
    expect(JSON.stringify(out.candidates)).toContain('symbol-definition-match');
  });

  it('runs a pattern given to the search client', async () => {
    write(root, { 'src/alpha.ts': 'zz123qq\n' });
    const result = await new RipgrepClient().search({ id: 'p', name: 'p', rootPath: root }, 'zz[0-9]+qq', 0);
    expect(result.matches.map((m) => m.relativePath)).toEqual(['src/alpha.ts']);
  });
});
