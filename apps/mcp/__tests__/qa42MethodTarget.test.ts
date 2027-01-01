/*
 * Independent verification of Redmine #42 (claude-qa).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runImpactCommand } from '../../cli/commands/analysisCommands';
import { handleImpact } from '../tools/analysisTools';
import { describeError } from '../toolRegistry';
import type { McpContextContainer } from '../composition';

const SVC = [
  'export class Svc {',
  '  start(): void {',
  '    audit();',
  '    if (ready) {',
  '      stop();',
  '    }',
  '  }',
  '',
  '  stop(): void {}',
  '}',
].join('\n');
const FILES: Record<string, string> = {
  'src/svc.ts': SVC,
  'src/use.ts': "import { Svc } from './svc';\nnew Svc().start();\n",
  'src/port.ts': 'export const f = (p: Port) => p.start();\n',
  'src/a/Dup.ts': 'export class Dup {\n  run(): void {}\n}\n',
  'src/b/Dup.ts': 'export class Dup {\n  run(): void {}\n}\n',
};

let root = '';
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-qa42-'));
  for (const dir of ['src/a', 'src/b']) mkdirSync(join(root, dir), { recursive: true });
  for (const [path, content] of Object.entries(FILES)) writeFileSync(join(root, path), content);
});
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const factory = () => createRepositoryContextContainer(root);
const impact = (target: string, file?: string) =>
  factory().impactUseCase.execute({ targetType: 'symbol', target, file, workspace: root });

describe('#42 method declaration', () => {
  it('finds a declared method and ranks class users above name-only users', async () => {
    const result = await impact('Svc.start');

    expect(result.target).toMatchObject({ kind: 'method', path: 'src/svc.ts', location: { startLine: 2 } });
    expect(result.impactCandidates.map((c) => c.path)).toEqual(['src/use.ts', 'src/port.ts']);
  });

  it.each(['audit', 'if'])('does not accept %s, which the class only uses inside a method', async (name) => {
    await expect(impact(`Svc.${name}`)).rejects.toMatchObject({ code: 'TARGET_NOT_FOUND' });
  });

  it('reports the declaration, not an earlier call to a function of the same name', async () => {
    expect((await impact('Svc.stop')).target.location).toEqual({ startLine: 9, endLine: 9 });
  });
});

describe('#42 same-named classes', () => {
  const paths = ['src/a/Dup.ts', 'src/b/Dup.ts'];

  it('keeps other errors without candidates', async () => {
    const error: unknown = await handleImpact(factory() as unknown as McpContextContainer, { target: 'Svc.nope', targetType: 'symbol' }).catch((e: unknown) => e);

    expect(describeError(error)).toBe("Method 'nope' declaration not found in class 'Svc': src/svc.ts");
  });

  it('selects one of them with a file', async () => {
    expect((await impact('Dup.run', paths[1])).target.path).toBe(paths[1]);
  });

  it('shows the candidates in the CLI error', async () => {
    const silent = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const error: unknown = await runImpactCommand({ argv: ['symbol', 'Dup.run'], workspace: root, quiet: true }, factory).catch((e: unknown) => e);
    silent.mockRestore();

    const text = JSON.stringify(error) + String(error);
    for (const path of paths) expect(text).toContain(path);
  });

  it('shows the candidates in the MCP error', async () => {
    const container = factory() as unknown as McpContextContainer;
    const error: unknown = await handleImpact(container, { target: 'Dup.run', targetType: 'symbol' }).catch((e: unknown) => e);

    // The server returns the text of describeError to the client.
    const text = describeError(error);
    for (const path of paths) expect(text).toContain(path);
  });
});
