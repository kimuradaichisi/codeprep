/*
 * Independent verification of Redmine #87 and #88 (claude-qa).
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
const NAMES = Object.keys(HANDLERS) as (keyof typeof HANDLERS)[];
const USE = "import { order } from './index';\norder;\n";
const USE_TOTAL = "import { total } from './index';\ntotal;\n";

let root = '';
const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa87-'));
  write('src/a.ts', 'export const order = 1;\n');
  write('src/b.ts', 'export const zzz = 1;\n');
  write('src/use.ts', USE);
});
// Git may still be closing in the folder. Only the asynchronous form waits and tries again.
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const args = { targetType: 'symbol', target: 'order', file: 'src/a.ts' } as const;
const viaMcp = (name: keyof typeof HANDLERS) =>
  HANDLERS[name](createRepositoryContextContainer(root) as unknown as McpContextContainer, args as never);
const viaCli = (name: keyof typeof HANDLERS) => {
  const { impactUseCase, inspectUseCase, relatedUseCase } = createCliContainer(root);
  return { impact: impactUseCase, inspect: inspectUseCase, related: relatedUseCase }[name].execute({ ...args });
};
// CLI and MCP name the workspace differently ("cli-workspace" and "workspace"), which is not part of this check.
const withoutId = (result: unknown) => ({ ...(result as object), repository: undefined });
const missing = async (name: keyof typeof HANDLERS, files: readonly string[]) => {
  const text = JSON.stringify(await viaMcp(name));
  return files.filter((file) => !text.includes(`"${file}"`));
};
const impacted = async () => ((await viaMcp('impact')) as { impactCandidates: { path: string }[] }).impactCandidates.map((c) => c.path).sort();

const BARRELS: Readonly<Record<string, readonly [barrel: string, use: string]>> = {
  'after a re-export of another file (#87)': ["export { order as b } from './b';\nexport { order } from './a';\n", USE],
  'far below an unrelated mention (#87)': [`// order\n${'export {};\n'.repeat(40)}export { order } from './a';\n`, USE],
  'over several lines (#88)': ["export {\n  order,\n} from './a';\n", USE],
  'over several lines with comments (#88)': ["export {\n  // the order\n  order, /* kept */\n  // end\n}\n  from './a'; // order\n", USE],
  'over several lines with CRLF (#88)': ["export {\r\n  order,\r\n} from './a';\r\n", USE],
  'under another name': ["export { order as total } from './a';\n", USE_TOTAL],
  'under another name over several lines': ["export {\n  order\n    as total,\n} from './a';\n", USE_TOTAL],
  'in a file with a syntax error below': ["export {\n  order,\n} from './a';\nconst = ;\n", USE],
};

describe('#87 #88 the barrel and its users are found', () => {
  it.each(Object.keys(BARRELS))('%s', async (key) => {
    const [barrel, use] = BARRELS[key]!;
    write('src/index.ts', barrel);
    write('src/use.ts', use);
    const found = await Promise.all(NAMES.map(async (name) => [name, await missing(name, ['src/index.ts', 'src/use.ts'])]));
    expect(found).toEqual(NAMES.map((name) => [name, []]));
    for (const name of NAMES) expect(withoutId(await viaCli(name))).toEqual(withoutId(await viaMcp(name)));
  });
});

describe('#87 #88 what is not a reference stays out', () => {
  it.each([
    ['a statement inside a string', "export const text = `\nexport {\n  order,\n} from './a';\n`;\nexport const order = 2;\n"],
    ['a statement inside a comment', "/*\nexport {\n  order,\n} from './a';\n*/\nexport const order = 2;\n"],
    ['the name from another file', "export {\n  order,\n} from './c';\n"],
  ])('users behind %s', async (_case, barrel) => {
    write('src/c.ts', 'export const order = 3;\n');
    write('src/index.ts', barrel);
    expect(await impacted()).not.toContain('src/use.ts');
  });

  it('users of the same alias from elsewhere', async () => {
    write('src/index.ts', "export { order as total } from './a';\n");
    write('src/use.ts', USE_TOTAL);
    write('src/elsewhere.ts', "import { total } from './c';\ntotal;\n");
    write('src/c.ts', 'export const total = 3;\n');
    expect(await impacted()).not.toContain('src/elsewhere.ts');
  });
});

// Must be the same before and after the change; printed so that the two versions can be compared.
describe('#87 #88 results that must not change', () => {
  it('prints other languages and a source above 1 MB', async () => {
    write('src/index.ts', "export { order as total } from './a';\n");
    write('src/p.py', 'from a import (\n  order,\n)\ntotal = order\n');
    write('src/total.py', 'total = 1\n');
    write('docs/x.md', 'The total and the order.\n');
    write('src/big.ts', `// order\nimport {\n  order,\n} from './a';\n${'// filler line\n'.repeat(75_000)}order;\n`);
    const { impactCandidates } = (await viaMcp('impact')) as { impactCandidates: { path: string }[] };
    const kept = impactCandidates.filter((c) => /\.(py|md)$|big\.ts$/.test(c.path));
    process.stdout.write(`QA87SAME ${JSON.stringify(kept)}\n`);
    expect(kept.map((c) => c.path)).toContain('src/big.ts');
  });
});
