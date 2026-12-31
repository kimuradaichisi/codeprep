// src/features/repository-context/application/ports.ts
import type { CandidateFile } from '../domain/CandidateFile';
import type { Project, ProjectId } from '../domain/Project';
import type { SourceExcerpt } from '../domain/SourceExcerpt';
import type { RecommendationReason } from '../domain/context-pack/Recommendation';

export type AnalysisWarningKind =
  | 'missingRg'
  | 'rgFailure'
  | 'matchLimit'
  | 'gitFailure'
  | 'unreadableFile'
  | 'oversizedFile'
  | 'invalidRoot'
  | 'outsideProject'
  | 'missingExcerpt'
  | 'recommendationFailure';

export type AnalysisWarning = Readonly<{
  kind: AnalysisWarningKind;
  projectId: ProjectId;
  relativePath?: string;
  message: string;
}>;

export type RipgrepMatch = Readonly<{
  relativePath: string;
  excerpts?: readonly SourceExcerpt[];
  /** Present when lines of this file were left out because it has too many matching lines. */
  truncated?: true;
  /** Matching lines that are not valid UTF-8, decoded with replacement characters. Not in `excerpts`. */
  undecodedLines?: readonly string[];
}>;

export type RipgrepResult = Readonly<{
  matches: readonly RipgrepMatch[];
  warning?: AnalysisWarning;
}>;

export type TextSearchState = 'ready' | 'missing' | 'error';

export type TextSearchStatus = Readonly<{
  state: TextSearchState;
  /** Reason when the state is not ready. */
  diagnostic?: string;
}>;

export type TextSearchProbePort = Readonly<{
  probe(): Promise<TextSearchStatus>;
}>;

export type GitMetadata = Readonly<{
  modifiedPaths: readonly string[];
  recentPaths: readonly string[];
  warning?: AnalysisWarning;
}>;

export type AnalyzedCandidate = CandidateFile &
  Readonly<{
    score: number;
    recommendationReasons?: readonly RecommendationReason[];
  }>;

export type AnalyzeProjectsInput = Readonly<{
  query: string;
  projectIds: readonly ProjectId[];
  contextLines: number;
}>;

export type AnalyzeProjectsResult = Readonly<{
  candidates: readonly AnalyzedCandidate[];
  warnings: readonly AnalysisWarning[];
}>;

export type ProjectRegistryPort = Readonly<{
  getByIds(projectIds: readonly ProjectId[]): Promise<readonly Project[]>;
}>;

/** 'files' asks only which files match: no lines are collected, however many there are. */
export type RipgrepOutput = 'lines' | 'files';

export type RipgrepPort = Readonly<{
  search(project: Project, query: string, contextLines: number, output?: RipgrepOutput): Promise<RipgrepResult>;
}>;

export type GitMetadataPort = Readonly<{
  getMetadata(project: Project): Promise<GitMetadata>;
}>;

/** Reads no more than the start of a file, for work that looks at every file of a project. */
export type FileHeadPort = Readonly<{
  readHead(project: Project, relativePath: string, maxBytes: number): Promise<Uint8Array | undefined>;
}>;

export type FileContentPort = Readonly<{
  canRead(project: Project, relativePath: string): Promise<boolean>;
  read(project: Project, relativePath: string): Promise<string | undefined>;
}>;

export type FileSizePort = Readonly<{
  getSize(project: Project, relativePath: string): Promise<number>;
}>;

export type ProjectFilePort = Readonly<{
  list(project: Project): Promise<readonly Readonly<{ relativePath: string; size: number }>[]>;
}>;

export type ClipboardPathPort = Readonly<{
  readText(): Promise<string>;
}>;

export type GitHistoryPort = Readonly<{
  getCommitPaths(project: Project, ref: string): Promise<Readonly<{ paths: readonly string[]; warning?: AnalysisWarning }>>;
}>;

export type AnalyzeProjectsPorts = Readonly<{
  projects: ProjectRegistryPort;
  ripgrep: RipgrepPort;
  gitMetadata: GitMetadataPort;
  fileContent: FileContentPort;
  fileSize: FileSizePort;
}>;

export * from './context-pack/buildContextPorts';
export * from './discovery/discoverFilesPorts';
