/*
 * Copyright 2026 CodePrep Contributors
 */
import * as vscode from 'vscode';
import { getRelativePath, normalizePath } from '../../../utils/path';
import { WorkspaceExcludeProvider } from './WorkspaceExcludeProvider';
import type { IsExcluded } from '../../../shared/filesystem/projectExclusion';

/**
 * VSCode ワークスペースのファイル検索を担当するクラス
 */
export class VSCodeWorkspaceRepository {
  private readonly workspaceRoot: string;
  private readonly rootUri?: vscode.Uri;
  private readonly excludeProvider: WorkspaceExcludeProvider;

  constructor(workspaceRoot: string, rootUri?: vscode.Uri) {
    this.workspaceRoot = normalizePath(workspaceRoot);
    this.rootUri = rootUri;
    this.excludeProvider = new WorkspaceExcludeProvider(this.workspaceRoot);
  }

  public async getFilesUnder(relativePath: string): Promise<string[]> {
    const glob = relativePath === '' || relativePath === '.' ? '**/*' : `${relativePath}/**/*`;
    const pattern = new vscode.RelativePattern(this.rootUri ?? this.workspaceRoot, glob);
    return this.findIncluded(pattern);
  }

  /** A caller that already built the filter passes it, so that git is asked once. */
  public async getAllFiles(isExcluded?: IsExcluded): Promise<string[]> {
    const pattern = this.rootUri ? new vscode.RelativePattern(this.rootUri, '**/*') : '**/*';
    return this.findIncluded(pattern, isExcluded);
  }

  private async findIncluded(pattern: vscode.GlobPattern, known?: IsExcluded): Promise<string[]> {
    const exclude = await this.excludeProvider.getExcludePattern();
    const uris = await vscode.workspace.findFiles(pattern, exclude);
    const isIgnored = known ?? (await this.excludeProvider.getIgnoreFilter());
    return uris.map((uri) => this.toRelativePath(uri)).filter((file) => !isIgnored(file));
  }

  private toRelativePath(uri: vscode.Uri): string {
    if (vscode.workspace.asRelativePath) {
      const rel = vscode.workspace.asRelativePath(uri, false);
      if (rel && rel !== uri.fsPath && rel !== uri.path) {
        return rel.replace(/\\/g, '/');
      }
    }
    const target = uri.fsPath || uri.path;
    return getRelativePath(this.workspaceRoot, target);
  }
}

