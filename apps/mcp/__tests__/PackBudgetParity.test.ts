import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';
import { runContextPackCommand } from '../../cli/commands/contextPackCommand';
import { handleBuildContextPack } from '../tools/buildContextPackTool';
import type { McpContextContainer } from '../composition';

let root = '';
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-budget-'));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'order.ts'), 'export const order = 1; // 注文\n');
  writeFileSync(join(root, 'src', 'order.test.ts'), '// 返品のテスト\n'.repeat(400));
  writeFileSync(join(root, 'AGENTS.md'), '- ルールを守る\n'.repeat(20));
});
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const runBoth = async () => {
  const output = join(root, '.codeprep-out.json');
  const factory = () => createRepositoryContextContainer(root);
  const cli = await runContextPackCommand(
    { task: 'order', files: ['src/order.ts'], tokenLimit: 1000, strategy: 'standard', workspace: root, output, quiet: true },
    factory
  );
  const printed = JSON.parse(readFileSync(output, 'utf8')) as typeof cli;
  const mcp = await handleBuildContextPack(factory() as unknown as McpContextContainer, {
    task: 'order', selectedEntryPoints: ['src/order.ts'], tokenLimit: 1000, strategy: 'standard',
  });
  return { cli: printed, mcp };
};

describe('CLI / MCP context pack budget', () => {
  it('omits the same files and reports the size of the returned text', async () => {
    const { cli, mcp } = await runBoth();
    expect(mcp.content).toBe(cli.content);
    expect(mcp.manifest).toEqual(cli.manifest);
    expect(cli.manifest.omittedEntries?.map((e) => e.relativePath)).toEqual(['src/order.test.ts']);
    expect(cli.metrics.totalTokens).toBe(Math.ceil(Buffer.byteLength(cli.content) / 4));
    expect(cli.metrics.totalTokens).toBeLessThanOrEqual(1000);
  });

  it('returns the same result for the same input', async () => {
    expect(await runBoth()).toEqual(await runBoth());
  });
});
