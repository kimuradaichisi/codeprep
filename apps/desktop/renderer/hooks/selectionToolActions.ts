import type { ChangedFilesRequest, DesktopApi } from '../../DesktopApi';
import type { AnalyzedCandidate } from '../../../../src/features/repository-context/application/ports';
import type { Project } from '../../../../src/features/repository-context/domain/Project';
import {
  extractPathReferences,
  matchPathReferences,
  type FileRef,
  type PathMatchResult,
} from '../../../../src/features/repository-context/domain/selection/PathReferenceMatcher';
import { findTestCounterparts } from '../../../../src/features/repository-context/domain/selection/TestCounterpartFinder';
import { desktopErrorMessage } from '../DesktopWorkflow';
import { candidateKey } from '../model/tokenBudget';
import { keyToFileRef } from './workspaceSelection';

export type SelectFiles = (files: readonly FileRef[]) => void;

const MAX_LISTED = 10;
const keyOf = (file: FileRef): string => candidateKey(file.projectId, file.relativePath);

const listed = (items: readonly string[]): string =>
  items.length > MAX_LISTED ? `${items.slice(0, MAX_LISTED).join(', ')} …(+${items.length - MAX_LISTED})` : items.join(', ');

export const toFileRefs = (files: readonly AnalyzedCandidate[]): readonly FileRef[] =>
  files.map(file => ({ projectId: file.projectId, relativePath: file.relativePath }));

export const selectFromText = (text: string, files: readonly FileRef[], select: SelectFiles): string => {
  const references = extractPathReferences(text);
  if (references.length === 0) return 'No file paths were found in the text.';
  const result = matchPathReferences(references, files);
  if (result.matched.length > 0) select(result.matched);
  return describeMatch(result);
};

const describeMatch = (result: PathMatchResult): string => [
  `Selected ${result.matched.length} files from the text.`,
  result.ambiguous.length ? `Ambiguous (refine the path): ${listed(result.ambiguous.map(a => `${a.reference} (${a.options.length})`))}` : '',
  result.unmatched.length ? `Not in project: ${listed(result.unmatched)}` : '',
].filter(Boolean).join('\n');

type ChangedOutcome = Readonly<{ project: Project; files: readonly FileRef[]; comparedTo?: string; error?: string }>;

const fetchChanged = async (api: DesktopApi, project: Project, request: ChangedFilesRequest): Promise<ChangedOutcome> => {
  try {
    const result = await api.listChangedFiles(project.id, request);
    const files = result.paths.map(relativePath => ({ projectId: project.id, relativePath }));
    return { project, files, comparedTo: result.comparedTo };
  } catch (error) {
    return { project, files: [], error: desktopErrorMessage(error) };
  }
};

export const selectGitChanges = async (
  api: DesktopApi,
  projects: readonly Project[],
  projectFiles: readonly FileRef[],
  request: ChangedFilesRequest,
  select: SelectFiles,
): Promise<string> => {
  if (projects.length === 0) return 'Add a project first.';
  const known = new Set(projectFiles.map(keyOf));
  const outcomes = await Promise.all(projects.map(project => fetchChanged(api, project, request)));
  const changed = outcomes.flatMap(outcome => outcome.files);
  const files = changed.filter(file => known.has(keyOf(file)));
  if (files.length > 0) select(files);
  return describeGit(outcomes, files.length, changed.length - files.length);
};

const describeGit = (outcomes: readonly ChangedOutcome[], selected: number, outside: number): string => {
  const compared = [...new Set(outcomes.flatMap(o => o.comparedTo ? [o.comparedTo] : []))].join(', ');
  const errors = outcomes.flatMap(o => o.error ? [`${o.project.name}: ${o.error}`] : []);
  return [
    compared ? `Selected ${selected} changed files (compared to ${compared}).` : '',
    outside > 0 ? `${outside} changed files are excluded from the file list and were skipped.` : '',
    ...errors,
  ].filter(Boolean).join('\n');
};

export const suggestTestFiles = (selectedKeys: readonly string[], projectFiles: readonly FileRef[]): readonly FileRef[] => {
  const selected = new Set(selectedKeys);
  const pathsByProject = groupPaths(projectFiles);
  const suggestions = selectedKeys
    .flatMap(key => keyToFileRef(key) ?? [])
    .flatMap(ref => findTestCounterparts(ref.relativePath, pathsByProject.get(ref.projectId) ?? [])
      .map(relativePath => ({ projectId: ref.projectId, relativePath })));
  const unique = new Map(suggestions.map(file => [keyOf(file), file]));
  return [...unique.values()].filter(file => !selected.has(keyOf(file)));
};

const groupPaths = (files: readonly FileRef[]): ReadonlyMap<string, readonly string[]> => {
  const groups = new Map<string, string[]>();
  for (const file of files) groups.set(file.projectId, [...(groups.get(file.projectId) ?? []), file.relativePath]);
  return groups;
};
