// src/features/repository-context/domain/ContextManifest.ts
import type { ProjectId } from '../Project';
import type { ContextBudget } from './ContextBudget';
import type { ContextEntry } from './ContextEntry';
import type { CandidateEvidence } from '../discovery/CandidateEvidence';

export type ContextManifest = Readonly<{
  projectId: ProjectId;
  task: string;
  entryPoints: readonly string[];
  entries: readonly ContextEntry[];
  budget: ContextBudget;
  evidences?: readonly CandidateEvidence[];
  /** Files left out to keep the pack within the token limit. Absent when nothing was left out. */
  omittedEntries?: readonly ContextEntry[];
}>;

export const createContextManifest = (
  projectId: ProjectId,
  task: string,
  entryPoints: readonly string[],
  entries: readonly ContextEntry[],
  budget: ContextBudget,
  evidences?: readonly CandidateEvidence[],
  omittedEntries?: readonly ContextEntry[]
): ContextManifest => Object.freeze({
  projectId,
  task,
  entryPoints: Object.freeze([...entryPoints]),
  entries: Object.freeze([...entries]),
  budget,
  ...(evidences && evidences.length > 0 ? { evidences: Object.freeze([...evidences]) } : {}),
  ...(omittedEntries && omittedEntries.length > 0 ? { omittedEntries: Object.freeze([...omittedEntries]) } : {}),
});
