// evaluation/orchestrator-poc/stage2/worktreeManager.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import type { TaskDefinition } from './types';

export interface IsolatedWorkspace {
  readonly workspacePath: string;
  readonly cleanup: () => void;
}

export function createIsolatedWorkspace(
  task: TaskDefinition,
  uniqueRunId: string
): IsolatedWorkspace {
  const baseDir = path.resolve(task.targetWorkspace);
  const targetDir = path.join(
    baseDir,
    '..',
    `tmp-worktree-${task.id}-${uniqueRunId}`
  );

  // If already exists, remove it
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }

  // Use git worktree to create clean detached HEAD workspace
  try {
    execSync(`git worktree add --detach "${targetDir}" ${task.targetCommit}`, {
      cwd: baseDir,
      stdio: 'pipe',
    });
  } catch {
    // Fallback: directory clone if worktree fails
    fs.cpSync(baseDir, targetDir, { recursive: true });
  }

  // Remove forbidden globs if any exist in the isolated worktree
  for (const glob of task.forbiddenGlobs) {
    const forbiddenPath = path.join(targetDir, glob.replace('/**', ''));
    if (fs.existsSync(forbiddenPath)) {
      fs.rmSync(forbiddenPath, { recursive: true, force: true });
    }
  }

  const cleanup = () => {
    try {
      execSync(`git worktree remove --force "${targetDir}"`, {
        cwd: baseDir,
        stdio: 'pipe',
      });
    } catch {
      // Ignore if not a worktree
    }
    if (fs.existsSync(targetDir)) {
      try {
        fs.rmSync(targetDir, { recursive: true, force: true });
      } catch {
        // Suppress Windows file-lock deletion failure
      }
    }
  };

  return {
    workspacePath: targetDir,
    cleanup,
  };
}
