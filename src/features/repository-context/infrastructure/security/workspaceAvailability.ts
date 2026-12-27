/*
 * Copyright 2026 CodePrep Contributors
 */
import { opendirSync, statSync } from 'fs';

/** Returns why the directory cannot be analyzed, or undefined when it can. */
export function findWorkspaceProblem(root: string): string | undefined {
  try {
    if (!statSync(root).isDirectory()) return `Workspace is not a directory: ${root}`;
    opendirSync(root).closeSync();
    return undefined;
  } catch {
    return `Workspace does not exist or cannot be read: ${root}`;
  }
}
