/*
 * Copyright 2026 CodePrep Contributors
 */
import * as path from 'path';

/**
 * 任意のパス文字列を POSIX 形式（/区切り）に正規化します。
 */
export function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

/**
 * ワークスペース相対かつ POSIX 形式のクリーンなパスへ一括変換します。
 * CLI および MCP のパブリック出力契約（Public Path Contract）として使用します。
 */
export function toRepositoryRelativePosixPath(rawPath: string, workspaceRoot?: string): string {
  let normalized = toPosixPath(rawPath.trim());
  if (workspaceRoot) {
    const rootPosix = toPosixPath(path.resolve(workspaceRoot));
    const resolvedPosix = toPosixPath(path.isAbsolute(rawPath) ? path.resolve(rawPath) : path.resolve(workspaceRoot, rawPath));
    if (resolvedPosix.toLowerCase().startsWith(rootPosix.toLowerCase())) {
      normalized = resolvedPosix.slice(rootPosix.length);
    }
  }
  // 先頭のスラッシュや "./" を除去
  normalized = normalized.replace(/^[/\\]+/, '').replace(/^\.\/+/, '');
  return normalized;
}


/**
 * パスが一時ファイル・エディタ退避ファイルか判定します。
 */
export function isTemporaryOrEditorFile(relativePath: string): boolean {
  const fileName = path.basename(relativePath).toLowerCase();
  if (fileName === '.ds_store' || fileName === 'thumbs.db') return true;
  if (fileName.startsWith('.~') || fileName.startsWith('~$')) return true;
  if (fileName.endsWith('.swp') || fileName.endsWith('.swo')) return true;
  return false;
}
