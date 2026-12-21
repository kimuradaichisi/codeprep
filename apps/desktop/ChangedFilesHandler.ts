import type { Project } from '../../src/features/repository-context/domain/Project';
import type { ChangedFilesQuery, ChangedFilesResult } from '../../src/features/repository-context/infrastructure/git/GitChangedFilesReader';
import type { ChangedFilesRequest } from './DesktopApi';

export type ChangedFilesDependencies = Readonly<{
  listProjects(): Promise<readonly Project[]>;
  listChanged(root: string, query: ChangedFilesQuery): Promise<ChangedFilesResult>;
}>;

export const INVALID_CHANGED_FILES_REQUEST = 'Invalid changed files request.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isMode = (value: unknown): value is ChangedFilesRequest['mode'] =>
  value === 'working' || value === 'base';

export const toChangedFilesRequest = (value: unknown): ChangedFilesRequest => {
  if (!isRecord(value) || !isMode(value.mode)) throw new Error(INVALID_CHANGED_FILES_REQUEST);
  const baseRef = optionalTrimmed(value.baseRef);
  return baseRef ? { mode: value.mode, baseRef } : { mode: value.mode };
};

const optionalTrimmed = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

export const handleListChangedFiles = async (
  deps: ChangedFilesDependencies,
  projectIdValue: unknown,
  requestValue: unknown,
): Promise<ChangedFilesResult> => {
  if (typeof projectIdValue !== 'string' || !projectIdValue) throw new Error('Project id is required.');
  const request = toChangedFilesRequest(requestValue);
  const project = (await deps.listProjects()).find(item => item.id === projectIdValue);
  if (!project) throw new Error('Project was not found.');
  try {
    return await deps.listChanged(project.rootPath, request);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'Unable to read git changes.');
  }
};
