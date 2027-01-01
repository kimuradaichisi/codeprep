import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRepositoryContextContainer } from '../../../src/features/repository-context/infrastructure/composition/RepositoryContextContainer';

const FILES: Record<string, string> = {
  'src/Exported.ts': 'export abstract class Exported {\n  run(): void {}\n  abstract stop(): void;\n}\n',
  'src/Default.ts': 'export default abstract class Default {}\n',
  'src/Local.ts': 'abstract class Local {}\nexport const use = Local;\n',
  'src/use.ts': "import { Exported } from './Exported';\nexport const call = (e: Exported) => e.run();\n",
};

let root = '';
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'codeprep-abstract-'));
  mkdirSync(join(root, 'src'), { recursive: true });
  for (const [path, content] of Object.entries(FILES)) writeFileSync(join(root, path), content);
});
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const factory = () => createRepositoryContextContainer(root);
const symbol = (target: string) => ({ targetType: 'symbol' as const, target, workspace: root });

describe('abstract class as a symbol target', () => {
  it.each(['Exported', 'Default', 'Local'])('is found by inspect, related and impact: %s', async (name) => {
    const path = `src/${name}.ts`;

    expect((await factory().inspectUseCase.execute(symbol(name))).result.target.path).toBe(path);
    expect((await factory().relatedUseCase.execute(symbol(name))).target.path).toBe(path);
    expect((await factory().impactUseCase.execute(symbol(name))).target.path).toBe(path);
  });

  it.each([['run', 2], ['stop', 3]] as const)('allows the method target Exported.%s', async (method, line) => {
    const result = await factory().impactUseCase.execute(symbol(`Exported.${method}`));

    expect(result.target).toMatchObject({ path: 'src/Exported.ts', location: { startLine: line } });
  });
});
