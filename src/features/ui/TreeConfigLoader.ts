/*
 * Copyright 2026 CodePrep Contributors
 */
import * as vscode from 'vscode';
import { ExcludePattern } from './domain/ExcludePattern';
import { patternExclusion } from '../../shared/filesystem/projectExclusion';
import { WorkspaceExcludeProvider } from '../selection/infrastructure/WorkspaceExcludeProvider';
import { VSCodeWorkspaceRepository } from '../selection/infrastructure/VSCodeWorkspaceRepository';

export type IsHidden = (relativePath: string, isDirectory: boolean) => boolean;

/** What the tree hides: the same files the listing (Select All) leaves out. */
export async function loadTreeExclusion(root: string | undefined, rootUri?: vscode.Uri): Promise<IsHidden> {
  const byRegex = regexExclusion();
  if (!root) return byRegex;
  try {
    const byListing = await listingExclusion(root, rootUri);
    return (path, isDirectory) => byRegex(path, isDirectory) || byListing(path, isDirectory);
  } catch {
    return byRegex;
  }
}

/** codeprep.excludePatterns: regular expressions that only the tree has. */
function regexExclusion(): IsHidden {
  const sources = vscode.workspace.getConfiguration('codeprep').get<string[]>('excludePatterns', []) || [];
  const patterns = sources.map((source) => ExcludePattern.createFromRegex(source));
  return (path) => patterns.some((pattern) => pattern.match(path));
}

async function listingExclusion(root: string, rootUri?: vscode.Uri): Promise<IsHidden> {
  const hideDirs = vscode.workspace.getConfiguration('codeprep').get<boolean>('hideExcludedDirectories', false);
  const isGitignored = await new WorkspaceExcludeProvider(root).getGitignoreFilter();
  const byDefault = patternExclusion();
  const repository = new VSCodeWorkspaceRepository(root, rootUri);
  const files = new Set(await repository.getAllFiles((path) => byDefault(path) || isGitignored(path)));
  const directories = parentDirectories(files);
  return (path, isDirectory) => {
    if (isGitignored(path, isDirectory)) return true;
    if (isDirectory) return Boolean(hideDirs) && !directories.has(path);
    // A default exclude such as .env stays visible: it can still be checked one by one.
    return !files.has(path) && !byDefault(path);
  };
}

function parentDirectories(files: ReadonlySet<string>): ReadonlySet<string> {
  const directories = new Set<string>();
  for (const file of files) {
    const segments = file.split('/');
    for (let end = 1; end < segments.length; end++) directories.add(segments.slice(0, end).join('/'));
  }
  return directories;
}
