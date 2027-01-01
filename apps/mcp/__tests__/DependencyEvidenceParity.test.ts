import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runContextCommand } from '../../cli/commands/contextCommand';
import { handlePrepareContext } from '../tools/prepareContextTool';
import type { McpContextContainer } from '../composition';

const TASK = 'Fix PaymentRetryPolicy';

let root = '';
let outputs = '';
beforeAll(() => {
  outputs = mkdtempSync(join(tmpdir(), 'codeprep-evidence-out-'));
  root = mkdtempSync(join(tmpdir(), 'codeprep-evidence-'));
  mkdirSync(join(root, 'src', 'lib'), { recursive: true });
  writeFileSync(
    join(root, 'src', 'PaymentRetryPolicy.ts'),
    "import { a } from './lib';\nimport { b } from './missing';\nexport class PaymentRetryPolicy {}\n"
  );
  writeFileSync(join(root, 'src', 'lib', 'index.ts'), 'export const a = 1;\n');
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await rm(outputs, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const factory = () => createRepositoryContextContainer(root);

type Evidence = { kind: string; relatedPath?: string };
type Candidates = readonly { evidence: readonly Evidence[] }[];

const dependencyPaths = (candidates: Candidates): string[] =>
  candidates.flatMap((c) => c.evidence).filter((e) => e.kind === 'dependency').map((e) => e.relatedPath ?? '');

describe('CLI / MCP dependency evidence', () => {
  it('names the same existing files', async () => {
    const output = join(outputs, 'context.json');
    await runContextCommand({ task: TASK, workspace: root, format: 'json', pack: false, output, quiet: true }, factory);
    const cli = JSON.parse(readFileSync(output, 'utf8')) as { result: { candidates: Candidates } };
    const mcp = (await handlePrepareContext(factory() as unknown as McpContextContainer, { task: TASK })) as unknown as {
      candidates: Candidates;
    };

    const paths = dependencyPaths(cli.result.candidates);
    expect(paths).toContain('src/lib/index.ts');
    expect(paths.every((p) => existsSync(join(root, p)))).toBe(true);
    expect(dependencyPaths(mcp.candidates)).toEqual(paths);
  });
});
