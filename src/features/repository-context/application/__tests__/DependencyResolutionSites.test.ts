/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, expect, it, vi } from 'vitest';
import { DependencyScanner } from '../../../engine/application/DependencyScanner';
import { createCandidateFile } from '../../domain/CandidateFile';
import { resolveCandidateDependencies } from '../context-pack/DesktopOutputHelpers';
import { extractDependencyEvidences } from '../discovery/CandidateEvidenceExtractors';
import { DiscoverFilesUseCase } from '../discovery/DiscoverFilesUseCase';
import type { DiscoverFilesPorts } from '../ports';

const MAIN = 'src/app/main.ts';
const EXPECTED = ['src/app/util.ts', 'src/app/lib/index.ts', 'src/app/esm.ts', 'src/app/types.d.ts', 'src/app/data.json'];
/** `outside/config.ts` shares its name with an import that points outside the repository. */
const PATHS = [MAIN, ...EXPECTED, 'outside/config.ts'];
const SOURCE = ['./util', './lib', './esm.js', './types', './data.json', './missing', '../../../outside/config']
  .map((specifier, i) => `import x${i} from '${specifier}';`)
  .join('\n');

const project = { id: 'p', name: 'p', rootPath: '/repo' };
const fileContent = { canRead: async () => true, read: async (_p: unknown, path: string) => (path === MAIN ? SOURCE : '') };
const listing = () => vi.fn(async () => PATHS.map((relativePath) => ({ relativePath, size: 1 })));
const candidate = createCandidateFile('p', MAIN, ['rgMatch']);

describe('dependency resolution is the same everywhere', () => {
  it('Desktop includes exactly the existing dependencies and lists once', async () => {
    const list = listing();
    const sources = { fileContent, dependencyScanner: new DependencyScanner(), files: { list } };

    const resolved = await resolveCandidateDependencies([candidate], [project], sources, true);

    expect(resolved.map((r) => r.candidate.relativePath)).toEqual([MAIN, ...EXPECTED]);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('candidate discovery includes exactly the existing dependencies', async () => {
    const list = listing();
    const ports = {
      projects: { getByIds: async () => [project] },
      files: { list },
      fileContent,
      dependencyScanner: new DependencyScanner(),
      fileSize: { getSize: async () => 1 },
      gitMetadata: { getMetadata: async () => ({ modifiedPaths: [MAIN] }) },
    } as unknown as DiscoverFilesPorts;

    const result = await new DiscoverFilesUseCase(ports).discover({ recipe: { kind: 'gitDiff' }, projectIds: ['p'] });

    expect(result.candidates.map((c) => c.relativePath)).toEqual([MAIN, ...EXPECTED]);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('dependency evidence names only existing files', async () => {
    const entry = { projectId: 'p', relativePath: MAIN, score: 1, reasons: [], matchedTerms: [] };
    const allFiles = PATHS.map((relativePath) => ({ relativePath }));

    const evidence = await extractDependencyEvidences(project, entry, fileContent, allFiles, new DependencyScanner());

    expect(evidence.map((e) => e.relatedPath)).toEqual(EXPECTED);
  });
});
