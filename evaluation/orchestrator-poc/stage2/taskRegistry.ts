// evaluation/orchestrator-poc/stage2/taskRegistry.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { TaskDefinition } from './types';

export const FROZEN_TASKS: readonly TaskDefinition[] = [
  {
    id: 'changesets-readconfig-contract',
    title: 'Changesets readConfig Telemetry Option Extension',
    targetWorkspace: 'D:/git/changesets',
    targetCommit: 'c73949ba7b3160a4aa5729223335c190de1528f8',
    anchor: {
      filePath: 'packages/config/src/parse.ts',
      symbolName: 'readConfig',
    },
    userPrompt: [
      'In packages/config/src/parse.ts, update readConfig to support an optional boolean option `telemetry`.',
      'When not specified in .changeset/config.json, it should default to false.',
      'Ensure the parsed Config return type includes telemetry and existing tests pass.',
    ].join(' '),
    acceptanceTestCommand: 'npm test -- packages/config',
    forbiddenGlobs: ['evaluation/**', '.git/logs/**'],
  },
  {
    id: 'changesets-getdependentsgraph',
    title: 'Changesets getDependentsGraph DevDependencies Option',
    targetWorkspace: 'D:/git/changesets',
    targetCommit: 'c73949ba7b3160a4aa5729223335c190de1528f8',
    anchor: {
      filePath: 'packages/get-dependents-graph/src/index.ts',
      symbolName: 'getDependentsGraph',
    },
    userPrompt: [
      'In packages/get-dependents-graph/src/index.ts, extend getDependentsGraph options to accept `includeDevDependencies?: boolean`.',
      'When true, consider devDependencies in the packages map.',
      'Maintain backward compatibility (default false) and ensure tests pass.',
    ].join(' '),
    acceptanceTestCommand: 'npm test -- packages/get-dependents-graph',
    forbiddenGlobs: ['evaluation/**', '.git/logs/**'],
  },
  {
    id: 'codeprep-confidence-bounds',
    title: 'CodePrep ContextConfidenceScorer Safe Bounds Check',
    targetWorkspace: 'D:/git/codeprep',
    targetCommit: '67bbfed9de7d6a35ea70de742af6b0bd8981957c',
    anchor: {
      filePath: 'src/features/repository-context/domain/confidence/ContextConfidenceScorer.ts',
      symbolName: 'ContextConfidenceScorer',
    },
    userPrompt: [
      'In src/features/repository-context/domain/confidence/ContextConfidenceScorer.ts,',
      'ensure all score adjustments strictly clamp final values between 0.0 and 1.0,',
      'and add a small bonus (0.05) when depth is exactly 1 without exceeding 1.0.',
    ].join(' '),
    acceptanceTestCommand: 'npx vitest run src/features/repository-context/domain/confidence/ContextConfidenceScorer.test.ts',
    forbiddenGlobs: ['evaluation/**', '.git/logs/**'],
  },
];

export function getTaskById(id: string): TaskDefinition {
  const task = FROZEN_TASKS.find((t) => t.id === id);
  if (!task) {
    throw new Error(`Task with id "${id}" not found in frozen task registry.`);
  }
  return task;
}
