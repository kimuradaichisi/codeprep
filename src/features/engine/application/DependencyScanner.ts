/*
 * Copyright 2026 CodePrep Contributors
 */
import * as path from 'path';
import { resolveImportPaths } from './resolveImportPaths';

const RELATIVE_IMPORT = /(?:import|from)\s+['"](\.[^'"]*)['"]/g;
/** `.` and `..`, alone or followed by a path. Anything else that starts with a dot is not relative. */
const RELATIVE_SPECIFIER = /^\.\.?(\/|$)/;

export class DependencyScanner {
  /**
   * With `files` (the repository file list), returns only the listed files that the imports resolve to.
   * Without it, returns the import paths as written, relative to the root and possibly without extension.
   */
  public async findDependencies(
    currentFile: string,
    content: string,
    root: string,
    files?: readonly string[]
  ): Promise<string[]> {
    const specifiers = Array.from(content.matchAll(RELATIVE_IMPORT), (m) => m[1] ?? '');
    if (files) {
      return resolveImportPaths(currentFile, specifiers.filter((s) => RELATIVE_SPECIFIER.test(s)), files);
    }
    const paths = specifiers.filter((s) => s.length > 1).map((s) => toRootRelative(currentFile, s, root));
    return Array.from(new Set(paths.filter((p) => p && !p.startsWith('..')))); // 空文字や未解決の親参照を除外
  }
}

const toRootRelative = (currentFile: string, specifier: string, root: string): string => {
  // currentFile のディレクトリを正しく取得（ルートからの相対パスとして扱う）
  const currentDir = path.dirname(currentFile);
  const basePath = currentDir === '.' ? root : path.join(root, currentDir);
  const absolute = path.resolve(basePath, specifier);
  const result = path.relative(root, absolute).replace(/\\/g, '/').replace(/^\.\//, '');
  // ルートの親を参照する場合は、エイリアスとして解決できないので正規化を試みる
  return result.startsWith('../') ? result.replace(/\.\.\//g, '') : result;
};
