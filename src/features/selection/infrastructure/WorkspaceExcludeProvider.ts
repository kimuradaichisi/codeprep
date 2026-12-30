/*
 * Copyright 2026 CodePrep Contributors
 */
import * as vscode from 'vscode';
import * as path from 'path';
import { DEFAULT_EXCLUDED_DIR_NAMES, KEY_EXCLUDED_PATTERNS } from '../../../shared/filesystem/defaultExcludes';
import { gitignoreExclusion, patternExclusion, type IsExcluded } from '../../../shared/filesystem/projectExclusion';

export const DEFAULT_GLOBS: readonly string[] = Object.freeze([
  ...DEFAULT_EXCLUDED_DIR_NAMES.map((n) => `**/${n}/**`),
  // .env.* is left to the judge below: a glob cannot keep .env.example.
  ...['.env', ...KEY_EXCLUDED_PATTERNS].map((p) => `**/${p}`),
]);

export class WorkspaceExcludeProvider {
  constructor(private readonly workspaceRoot: string) {}

  /** Passed to findFiles. .gitignore is applied to the results instead: see getIgnoreFilter. */
  public async getExcludePattern(): Promise<string | undefined> {
    const config = vscode.workspace.getConfiguration('codeprep');
    const userExcludes = config.get<string[]>('exclude', []) || [];
    const all = Array.from(new Set([...DEFAULT_GLOBS, ...userExcludes].filter(Boolean)));
    if (all.length === 0) return undefined;
    if (all.length === 1) return all[0];
    return `{${all.join(',')}}`;
  }

  /** The shared judge; codeprep.exclude is left to findFiles, which understands its globs. */
  public async getIgnoreFilter(): Promise<IsExcluded> {
    const byDefault = patternExclusion();
    const byGitignore = await this.getGitignoreFilter();
    return (path, isDirectory) => byDefault(path, isDirectory) || byGitignore(path, isDirectory);
  }

  public async getGitignoreFilter(): Promise<IsExcluded> {
    const config = vscode.workspace.getConfiguration('codeprep');
    return gitignoreExclusion({
      root: this.workspaceRoot,
      useGitignore: config.get<boolean>('useGitignore', true) ?? true,
      readGitignore: () => this.readGitignoreLines(),
    });
  }

  private async readGitignoreLines(): Promise<string[]> {
    try {
      const gitignoreUri = vscode.Uri.file(path.join(this.workspaceRoot, '.gitignore'));
      const buf = await vscode.workspace.fs.readFile(gitignoreUri);
      return new TextDecoder().decode(buf).split(/\r?\n/);
    } catch {
      return [];
    }
  }
}
