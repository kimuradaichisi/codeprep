/*
 * Copyright 2026 CodePrep Contributors
 */
import * as vscode from 'vscode';
import * as path from 'path';
import { DEFAULT_EXCLUDED_DIR_NAMES, SENSITIVE_EXCLUDED_PATTERNS } from '../../../shared/filesystem/defaultExcludes';
import { GitignoreMatcher } from '../../../shared/filesystem/GitignoreMatcher';
import { tryGitIgnoreFilter, type IgnoreFilter } from './gitIgnoredFiles';

export const DEFAULT_GLOBS: readonly string[] = Object.freeze([
  ...DEFAULT_EXCLUDED_DIR_NAMES.map((n) => `**/${n}/**`),
  ...SENSITIVE_EXCLUDED_PATTERNS.map((p) => `**/${p}`),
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

  /** Same rules as Desktop and CLI: ask git, and match .gitignore ourselves when git cannot. */
  public async getIgnoreFilter(): Promise<IgnoreFilter> {
    const config = vscode.workspace.getConfiguration('codeprep');
    if (!(config.get<boolean>('useGitignore', true) ?? true)) return () => false;
    return (await tryGitIgnoreFilter(this.workspaceRoot)) ?? this.matcherFilter();
  }

  private async matcherFilter(): Promise<IgnoreFilter> {
    const matcher = new GitignoreMatcher(await this.readGitignoreLines());
    return (path) => matcher.isIgnored(path, false);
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
