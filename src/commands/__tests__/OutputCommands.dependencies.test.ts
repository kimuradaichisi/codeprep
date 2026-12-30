/*
 * Copyright 2026 CodePrep Contributors
 */
import * as path from 'path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
  workspace: { getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }) },
  window: {},
}));

import { OutputCommands, type OutputCommandsDeps } from '../OutputCommands';
import { ok } from '../../shared/domain/Result';

const EXPECTED = ['src/app/util.ts', 'src/app/lib/index.ts', 'src/app/esm.ts', 'src/app/types.d.ts', 'src/app/data.json'];
const MAIN = 'src/app/main.ts';
const SOURCE = ['./util', './lib', './esm.js', './types', './data.json', '../../../outside/config']
  .map((specifier, i) => `import x${i} from '${specifier}';`)
  .join('\n');

type Processor = { processFiles(paths: string[], options: unknown): Promise<{ path: string }[]> };

describe('OutputCommands: dependencies', () => {
  it('includes the existing dependencies and lists the workspace once', async () => {
    const root = path.resolve('/repo');
    const getAllFiles = vi.fn(async () => [MAIN, ...EXPECTED, 'outside/config.ts']);
    const fileSystem = {
      getFileSize: async () => ok(1),
      readFile: async (full: string) => ok(full.endsWith('main.ts') ? SOURCE : ''),
    };
    const commands = new OutputCommands({ root, fileSystem, workspaceRepo: { getAllFiles } } as unknown as OutputCommandsDeps);

    const files = await (commands as unknown as Processor).processFiles([MAIN], { includeDependencies: true });

    expect(files.map((f) => f.path)).toEqual([MAIN, ...EXPECTED]);
    expect(getAllFiles).toHaveBeenCalledTimes(1);
  });
});
