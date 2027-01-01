/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { createMcpContainer } from '../composition';
import { handlePrepareContext } from '../tools/prepareContextTool';

describe('codeprep_prepare_context pinned files', { timeout: 30_000 }, () => {
  let ws: string;

  beforeAll(async () => {
    ws = await mkdtemp(join(tmpdir(), 'codeprep-mcp-pin-'));
    await mkdir(join(ws, 'src'), { recursive: true });
    await writeFile(join(ws, 'src/OrderService.ts'), 'export class OrderService {}\n');
    await writeFile(join(ws, 'src/Zeta.ts'), 'export const zeta = 1;\n');
  });

  afterAll(async () => {
    await rm(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  const task = 'Fix order service';

  it('pins files given as anchors or explicitPaths', async () => {
    const container = createMcpContainer(ws);
    for (const input of [{ anchors: [{ kind: 'file', path: 'src/Zeta.ts' }] }, { explicitPaths: ['src/Zeta.ts'] }]) {
      const result = await handlePrepareContext(container, { task, ...input });
      expect(result.candidates.map((c) => c.relativePath)).toContain('src/Zeta.ts');
    }
  });

  it('fails instead of ignoring a file that cannot be used', async () => {
    const container = createMcpContainer(ws);
    await expect(handlePrepareContext(container, { task, explicitPaths: ['src/None.ts'] })).rejects.toThrow('File not found');
    await expect(handlePrepareContext(container, { task, explicitPaths: ['../x.ts'] })).rejects.toThrow('traversal');
  });
});
