// apps/desktop/TaskContextPackLoader.ts
import type { Project } from '../../src/features/repository-context/domain/Project';
import type { ContextEntry } from '../../src/features/repository-context/domain/context-pack/ContextEntry';
import type { DesktopContextFile } from '../../src/features/repository-context/application/ports';
import type { AdaptivePackMode } from '../../src/features/repository-context/domain/discovery/ContextConfidence';
import { canReadProjectFile, readProjectFile } from '../../src/features/repository-context/infrastructure/filesystem/ProjectFileContentReader';
import { DesktopContextFormatter } from '../../src/features/repository-context/infrastructure/formatting/DesktopContextFormatter';
import type { DesktopMainServices } from './DesktopComposition';
import { buildTaskContextPromptHeader } from './TaskContextPromptHeader';

export type PackLoaderDependencies = Pick<DesktopMainServices, 'fileContent' | 'formatter'>;

const createDefaultPackLoaderDeps = (): PackLoaderDependencies => ({
  fileContent: { canRead: canReadProjectFile, read: readProjectFile },
  formatter: new DesktopContextFormatter(),
});

export const loadPackContent = async (
  project: Project,
  entries: readonly ContextEntry[],
  task?: string,
  strategy: AdaptivePackMode = 'standard',
  deps: PackLoaderDependencies = createDefaultPackLoaderDeps(),
): Promise<string> => {
  const files: DesktopContextFile[] = [];
  for (const entry of entries) {
    const content = await deps.fileContent.read(project, entry.relativePath);
    if (content !== undefined) {
      files.push({ relativePath: entry.relativePath, content });
    }
  }
  const rawBody = deps.formatter.format({ format: 'markdown', files });
  if (!task) return rawBody;
  const header = buildTaskContextPromptHeader(task, strategy, entries);
  return header + rawBody;
};
