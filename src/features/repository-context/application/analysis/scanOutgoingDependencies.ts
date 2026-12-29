/*
 * Copyright 2026 CodePrep Contributors
 */
import type { RepositoryAnalysisPorts } from './analysisPorts';

/** Repository files that the file at `targetPath` imports. Empty when they cannot be scanned. */
export async function scanOutgoingDependencies(
  targetPath: string,
  ports: RepositoryAnalysisPorts
): Promise<readonly string[]> {
  const { dependencyScanner, fileContentPort, filesPort, project } = ports;
  if (!dependencyScanner) return [];
  try {
    const content = await fileContentPort.read(project, targetPath);
    if (typeof content !== 'string') return [];
    const files = (await filesPort.list(project)).map((f) => f.relativePath);
    return await dependencyScanner.findDependencies(targetPath, content, project.rootPath, files);
  } catch {
    return [];
  }
}
