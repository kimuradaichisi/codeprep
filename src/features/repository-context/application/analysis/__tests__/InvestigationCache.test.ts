/*
 * Copyright 2026 CodePrep Contributors
 */
import { describe, expect, it, vi } from 'vitest';
import type { RepositoryAnalysisPorts } from '../analysisPorts';
import { withInvestigationCache } from '../investigationCache';
import { createSearchWarningScope } from '../searchWarningScope';

const project = { id: 'p', name: 'p', rootPath: '/repo' };
const warning = { kind: 'ripgrepFailed' as const, projectId: 'p', projectName: 'p', message: 'failed' };

const setUp = () => {
  const search = vi.fn().mockResolvedValue({ matches: [], warning });
  const read = vi.fn().mockResolvedValue([]);
  const ports = { project, ripgrep: { search }, moduleStatements: { read, ownExport: vi.fn() } } as unknown as RepositoryAnalysisPorts;
  return { search, read, ports };
};

describe('withInvestigationCache (#96)', () => {
  it('runs a search and reads a file once, and reports the warning once', async () => {
    const { search, read, ports } = setUp();
    const scope = createSearchWarningScope(withInvestigationCache(ports));
    await scope.ports.ripgrep!.search(project, 'order', 0);
    await scope.ports.ripgrep!.search(project, 'order', 0);
    await scope.ports.moduleStatements!.read(project, 'a.ts');
    await scope.ports.moduleStatements!.read(project, 'a.ts');

    expect(search).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
    expect(scope.warnings()).toHaveLength(1);
  });

  it('asks again in the next investigation, with its warning', async () => {
    const { search, ports } = setUp();
    for (let i = 0; i < 2; i += 1) {
      const scope = createSearchWarningScope(withInvestigationCache(ports));
      await scope.ports.ripgrep!.search(project, 'order', 0);
      expect(scope.warnings()).toHaveLength(1);
    }
    expect(search).toHaveBeenCalledTimes(2);
  });
});
