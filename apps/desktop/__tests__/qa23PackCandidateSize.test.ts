// QA (claude-qa) independent acceptance test for Redmine #23: sizes come from the real files.
import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ProjectRegistryStore } from '../../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { handleBuildTaskContext } from '../TaskContextHandler';

let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'qa23-')); });
afterEach(async () => { await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

it('returns the byte size on disk for every packed file, including empty and non-ASCII ones', async () => {
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src', 'entry.ts'), 'import "./empty";\nimport { ja } from "./ja";\nexport const entry = ja;\n');
  await writeFile(join(root, 'src', 'ja.ts'), 'export const ja = "返品処理";\n');
  await writeFile(join(root, 'src', 'empty.ts'), '');
  const registry = new ProjectRegistryStore(join(root, 'projects.json'));
  await registry.saveAll([{ id: 'p1', name: 'qa', rootPath: root }]);

  const { candidates } = await handleBuildTaskContext(registry, { projectId: 'p1', task: 't', entryPoints: ['src/entry.ts'], strategy: 'fast' });

  const paths = candidates.map(candidate => candidate.relativePath);
  expect(paths).toEqual(expect.arrayContaining(['src/entry.ts', 'src/ja.ts', 'src/empty.ts']));
  const onDisk = await Promise.all(paths.map(async path => (await stat(join(root, path))).size));
  expect(candidates.map(candidate => candidate.size)).toEqual(onDisk);
});
