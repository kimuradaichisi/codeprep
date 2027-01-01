import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runImpactCommand, runInspectCommand } from '../../cli/commands/analysisCommands';
import { createStructuredErrorResponse, formatErrorCandidates, CliError } from '../../cli/errors/cliError';
import { handleImpact } from '../tools/analysisTools';
import { describeError } from '../toolRegistry';
import type { McpContextContainer } from '../composition';

const PATHS = ['src/a/Dup.ts', 'src/b/Dup.ts'];

let root = '';
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-ambiguous-'));
  for (const dir of ['src/a', 'src/b']) mkdirSync(join(root, dir), { recursive: true });
  for (const path of PATHS) writeFileSync(join(root, path), 'export class Dup {\n  run(): void {}\n}\n');
});
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const factory = () => createRepositoryContextContainer(root);
const failureOf = (run: Promise<unknown>): Promise<unknown> => run.then(() => undefined, (error: unknown) => error);

describe('AMBIGUOUS_SYMBOL shows its candidates', () => {
  it.each([
    ['inspect', runInspectCommand, 'Dup'],
    ['impact', runImpactCommand, 'Dup.run'],
  ] as const)('CLI %s', async (_name, run, target) => {
    const error = await failureOf(run({ argv: ['symbol', target], workspace: root, quiet: true }, factory));
    const payload = createStructuredErrorResponse(error);

    expect(payload.schemaVersion).toBe(1);
    expect(payload.error.code).toBe('AMBIGUOUS_SYMBOL');
    expect(payload.error.candidates?.map((c) => c.path).sort()).toEqual(PATHS);
    const lines = formatErrorCandidates((error as CliError).candidates).join('\n');
    for (const path of PATHS) expect(lines).toContain(path);
  });

  it('MCP names the paths and the file argument', async () => {
    const container = factory() as unknown as McpContextContainer;
    const message = describeError(await failureOf(handleImpact(container, { target: 'Dup.run', targetType: 'symbol' })));

    for (const path of PATHS) expect(message).toContain(path);
    expect(message).toContain('"file"');
  });

  it('leaves other errors without the candidates item', async () => {
    const error = await failureOf(runInspectCommand({ argv: ['symbol', 'Nothing'], workspace: root, quiet: true }, factory));

    expect(createStructuredErrorResponse(error).error).not.toHaveProperty('candidates');
  });
});
