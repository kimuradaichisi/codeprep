/*
 * Copyright 2026 CodePrep Contributors
 */
import { resolveImportPaths } from './resolveImportPaths';

const RELATIVE_IMPORT = /(?:import|from)\s+['"](\.[^'"]*)['"]/g;
/** `.` and `..`, alone or followed by a path. Anything else that starts with a dot is not relative. */
const RELATIVE_SPECIFIER = /^\.\.?(\/|$)/;

export class DependencyScanner {
  /** Returns only the files of the repository file list that the relative imports resolve to. */
  public async findDependencies(currentFile: string, content: string, files: readonly string[]): Promise<string[]> {
    const specifiers = Array.from(content.matchAll(RELATIVE_IMPORT), (m) => m[1] ?? '');
    return resolveImportPaths(currentFile, specifiers.filter((s) => RELATIVE_SPECIFIER.test(s)), files);
  }
}
