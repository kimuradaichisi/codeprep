import type { Project } from '../../src/features/repository-context/domain/Project';
import type {
  ImpactAnalysisInput,
  ImpactAnalysisResult,
  RelatedTargetsInput,
  RelatedTargetsResult,
} from '../../src/features/repository-context/application/analysis';
import type { RelatedFilesRequest, RelatedFilesResponse } from './DesktopApi';

export type RelatedFilesDependencies = Readonly<{
  listProjects(): Promise<readonly Project[]>;
  related(root: string, input: RelatedTargetsInput): Promise<RelatedTargetsResult>;
  impact(root: string, input: ImpactAnalysisInput): Promise<ImpactAnalysisResult>;
}>;

export const INVALID_RELATED_REQUEST = 'Invalid related files request.';
export const MAX_RELATED_FILES = 30;

const KINDS: readonly RelatedFilesRequest['kind'][] = ['imports', 'importedBy', 'impact'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const toRelatedFilesRequest = (value: unknown): RelatedFilesRequest => {
  if (!isRecord(value)) throw new Error(INVALID_RELATED_REQUEST);
  const { path, kind } = value;
  if (typeof path !== 'string' || !path.trim()) throw new Error(INVALID_RELATED_REQUEST);
  if (typeof kind !== 'string' || !KINDS.includes(kind as RelatedFilesRequest['kind'])) throw new Error(INVALID_RELATED_REQUEST);
  return { path: path.trim(), kind: kind as RelatedFilesRequest['kind'] };
};

const normalize = (path: string): string => path.replace(/\\/g, '/');

const toPaths = (candidates: readonly Readonly<{ relativePath: string }>[], self: string): readonly string[] => {
  const own = normalize(self);
  const paths = candidates.map(candidate => normalize(candidate.relativePath)).filter(path => path !== own);
  return [...new Set(paths)].slice(0, MAX_RELATED_FILES);
};

const findCandidates = async (
  deps: RelatedFilesDependencies,
  root: string,
  request: RelatedFilesRequest,
): Promise<readonly Readonly<{ relativePath: string }>[]> => {
  const base = { targetType: 'file' as const, target: request.path, workspace: root, limit: MAX_RELATED_FILES };
  if (request.kind === 'impact') return (await deps.impact(root, base)).impactCandidates;
  const direction = request.kind === 'imports' ? 'outgoing' : 'incoming';
  return (await deps.related(root, { ...base, direction, depth: 1 })).candidates;
};

export const handleFindRelatedFiles = async (
  deps: RelatedFilesDependencies,
  projectIdValue: unknown,
  requestValue: unknown,
): Promise<RelatedFilesResponse> => {
  if (typeof projectIdValue !== 'string' || !projectIdValue) throw new Error('Project id is required.');
  const request = toRelatedFilesRequest(requestValue);
  const project = (await deps.listProjects()).find(item => item.id === projectIdValue);
  if (!project) throw new Error('Project was not found.');
  try {
    return { paths: toPaths(await findCandidates(deps, project.rootPath, request), request.path) };
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'Unable to analyze related files.');
  }
};
