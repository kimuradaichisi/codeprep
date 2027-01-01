/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

/** A line with another name next to a `$` does not hide a later line that uses the symbol (#98). */
describe('reference after a dollar neighbour', { timeout: 30000 }, () => {
  let ws: string;

  beforeAll(async () => {
    ws = await mkdtemp(join(tmpdir(), 'codeprep-dollar-'));
    await mkdir(join(ws, 'src'));
    await writeFile(join(ws, 'src/b.ts'), 'export const order = 1;\n');
    await writeFile(join(ws, 'src/use.ts'), "import * as z from './b';\n// $order\nconst a = 1;\nz.order;\n");
    await writeFile(join(ws, 'src/other.ts'), 'const x = 1;\nconst $order = x;\n');
  });

  afterAll(async () => {
    await rm(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  const request = { targetType: 'symbol' as const, target: 'order', file: 'src/b.ts' };

  it.each(['impactUseCase', 'inspectUseCase', 'relatedUseCase'] as const)('%s lists the file that uses the name', async (useCase) => {
    const result = JSON.stringify(await createRepositoryContextContainer(ws)[useCase].execute({ ...request, workspace: ws }));
    expect(result).toContain('src/use.ts');
    expect(result).not.toContain('src/other.ts');
  });
});
