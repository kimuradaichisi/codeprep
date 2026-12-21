// apps/desktop/DesktopComposition.test.ts
import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../src/features/repository-context/domain/Project';

vi.mock('../../src/features/repository-context/infrastructure/filesystem/ProjectFileTree', () => ({
  listProjectFiles: vi.fn(async () => ['src/a.ts', 'src/b.ts']),
}));

vi.mock('../../src/features/repository-context/infrastructure/filesystem/ProjectFileContentReader', () => ({
  canReadProjectFile: vi.fn(async () => true),
  readProjectFile: vi.fn(async () => 'content'),
  getProjectFileSize: vi.fn(async (_project: Project, rel: string) => (rel === 'src/a.ts' ? 12 : 34)),
}));

import { createDesktopMainServices, createDesktopSessionState } from './DesktopComposition';

describe('DesktopComposition', () => {
  it('creates all required services and resolves project file sizes through files port', async () => {
    const services = createDesktopMainServices();
    const project: Project = { id: 'p1', name: 'proj', rootPath: '/repo' };

    const files = await services.files.list(project);
    expect(files).toEqual([
      { relativePath: 'src/a.ts', size: 12 },
      { relativePath: 'src/b.ts', size: 34 },
    ]);
    expect(services.ripgrep).toBeDefined();
    expect(services.gitMetadata).toBeDefined();
    expect(services.gitHistory).toBeDefined();
    expect(services.gitCoChange).toBeDefined();
    expect(services.gitChangedFiles).toBeDefined();
    expect(services.dependencyScanner).toBeDefined();
    expect(services.docGraph).toBeDefined();
    expect(services.formatter).toBeDefined();
    expect(services.recommendations.markdownLink).toBeDefined();
    expect(services.recommendations.nameHeading).toBeDefined();
    expect(services.recommendations.gitCoChange).toBe(services.gitCoChange);
    expect(services.recommendations.directoryProximity).toBeDefined();
  });

  it('isolates session state across instances and manages scan lifecycle safely', () => {
    const sessionA = createDesktopSessionState();
    const sessionB = createDesktopSessionState();

    sessionA.setLastChosenPath('C:/alpha');
    expect(sessionA.getLastChosenPath()).toBe('C:/alpha');
    expect(sessionB.getLastChosenPath()).toBeUndefined();

    const firstController = sessionA.startScan();
    sessionA.updateScanProgress(42);
    expect(sessionA.getScanCount()).toBe(42);
    expect(sessionB.getScanCount()).toBe(0);

    const secondController = sessionA.startScan();
    expect(sessionA.getScanCount()).toBe(0);

    sessionA.finishScan(firstController);
    expect(secondController.signal.aborted).toBe(false);

    sessionA.cancelScan();
    expect(secondController.signal.aborted).toBe(true);
    expect(firstController.signal.aborted).toBe(false);

    // キャンセル後に再度 cancelScan を呼んでもエラーにならない
    sessionA.cancelScan();
    sessionA.finishScan(secondController);
  });
});
