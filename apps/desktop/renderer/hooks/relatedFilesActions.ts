import type { DesktopApi, RelatedFilesRequest } from '../../DesktopApi';
import type { FileRef } from '../../../../src/features/repository-context/domain/selection/PathReferenceMatcher';
import { findTestCounterparts } from '../../../../src/features/repository-context/domain/selection/TestCounterpartFinder';
import { desktopErrorMessage } from '../DesktopWorkflow';
import { candidateKey } from '../model/tokenBudget';

export type RelatedKind = RelatedFilesRequest['kind'] | 'tests';

export const RELATED_KIND_LABELS: Readonly<Record<RelatedKind, string>> = {
  imports: 'imported files',
  importedBy: 'importing files',
  tests: 'test files',
  impact: 'impacted files',
};

export const RELATED_MENU_LABELS: Readonly<Record<RelatedKind, string>> = {
  imports: 'Add files it imports',
  importedBy: 'Add files that import it',
  tests: 'Add its test files',
  impact: 'Add impacted files (impact analysis)',
};

const keyOf = (file: FileRef): string => candidateKey(file.projectId, file.relativePath);

const describeAdded = (kind: RelatedKind, path: string, found: number, added: number): string => {
  const label = RELATED_KIND_LABELS[kind];
  if (found === 0) return `No ${label} found for ${path}.`;
  if (added === 0) return `All ${found} ${label} for ${path} are already selected.`;
  return `Added ${added} ${label} for ${path}${added < found ? ` (${found - added} already selected)` : ''}.`;
};

const stripExtension = (path: string): string => path.replace(/\.[^./]+$/, '');

export const resolveKnownPaths = (paths: readonly string[], known: readonly string[]): readonly string[] => {
  const exact = new Set(known);
  const byStem = new Map<string, string[]>();
  for (const path of known) byStem.set(stripExtension(path), [...(byStem.get(stripExtension(path)) ?? []), path]);
  const resolved = paths.flatMap(path => {
    if (exact.has(path)) return [path];
    const matches = byStem.get(path) ?? byStem.get(`${path}/index`) ?? [];
    return matches.length === 1 ? matches : [];
  });
  return [...new Set(resolved)];
};

const findFiles = async (api: DesktopApi, target: FileRef, kind: RelatedKind, projectFiles: readonly FileRef[]): Promise<readonly string[]> => {
  if (kind === 'tests') {
    const sameProject = projectFiles.filter(file => file.projectId === target.projectId).map(file => file.relativePath);
    return findTestCounterparts(target.relativePath, sameProject);
  }
  return (await api.findRelatedFiles(target.projectId, { path: target.relativePath, kind })).paths;
};

export const addRelatedFiles = async (
  api: DesktopApi,
  target: FileRef,
  kind: RelatedKind,
  context: Readonly<{
    projectFiles: readonly FileRef[];
    selectedKeys: readonly string[];
    select: (files: readonly FileRef[]) => void;
  }>,
): Promise<string> => {
  try {
    const sameProject = context.projectFiles.filter(file => file.projectId === target.projectId).map(file => file.relativePath);
    const paths = resolveKnownPaths(await findFiles(api, target, kind, context.projectFiles), sameProject);
    const files = paths.map(relativePath => ({ projectId: target.projectId, relativePath }));
    const selected = new Set(context.selectedKeys);
    const fresh = files.filter(file => !selected.has(keyOf(file)));
    if (fresh.length > 0) context.select(fresh);
    return describeAdded(kind, target.relativePath, files.length, fresh.length);
  } catch (error) {
    return desktopErrorMessage(error);
  }
};
