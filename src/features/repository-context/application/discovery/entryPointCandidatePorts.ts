// src/features/repository-context/application/entryPointCandidatePorts.ts
import type { Project, ProjectId } from '../../domain/Project';
import type {
  EntryPointCandidate,
  EntryPointCandidateEvidence,
  EntryPointCandidateReason,
} from '../../domain/discovery/EntryPointCandidate';
import type {
  AnalysisWarning,
  FileContentPort,
  FileHeadPort,
  ProjectFilePort,
  ProjectRegistryPort,
  RipgrepPort,
} from '../ports';

export interface EntryPointCandidateSource {
  discover(
    project: Project,
    terms: readonly string[],
    task?: string
  ): Promise<readonly EntryPointCandidateEvidence[]>;
}

export type DiscoverEntryPointCandidatesInput = Readonly<{
  task: string;
  projectIds?: readonly ProjectId[];
  maxCandidates?: number;
  manualPinnedPaths?: readonly string[];
  customWeights?: Partial<Record<EntryPointCandidateReason, number>>;
}>;

export type DiscoverEntryPointCandidatesResult = Readonly<{
  candidates: readonly EntryPointCandidate[];
  terms: readonly string[];
  warnings: readonly AnalysisWarning[];
  /** Files near the top of both rankings, as `projectId:relativePath`. For judging confidence, not for output. */
  topOfBothRankings: readonly string[];
}>;

export type DiscoverEntryPointCandidatesPorts = Readonly<{
  projects: ProjectRegistryPort;
  files: ProjectFilePort;
  ripgrep?: RipgrepPort;
  fileContent?: FileContentPort;
  /** Without it there is no full-text search. */
  fileHead?: FileHeadPort;
  customSources?: readonly EntryPointCandidateSource[];
}>;
