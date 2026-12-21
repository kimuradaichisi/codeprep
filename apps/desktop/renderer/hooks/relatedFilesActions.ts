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

type Counts = Readonly<{ found: number; added: number; ambiguous: number }>;

const describeAdded = (kind: RelatedKind, path: string, { found, added, ambiguous }: Counts): string => {
  const label = RELATED_KIND_LABELS[kind];
  const skipped = ambiguous > 0 ? ` ${ambiguous} ambiguous paths were skipped.` : '';
  if (found === 0) return `No ${label} found for ${path}.${skipped}`;
  if (added === 0) return `All ${found} ${label} for ${path} are already selected.${skipped}`;
  return `Added ${added} ${label} for ${path}${added < found ? ` (${found - added} already selected)` : ''}.${skipped}`;
};

const stripExtension = (path: string): string => path.replace(/\.[^./]+$/, '');

export type ResolvedPaths = Readonly<{ paths: readonly string[]; ambiguous: number }>;

export const resolveKnownPaths = (paths: readonly string[], known: readonly string[]): ResolvedPaths => {
  const exact = new Set(known);
  const byStem = new Map<string, string[]>();
  for (const path of known) byStem.set(stripExtension(path), [...(byStem.get(stripExtension(path)) ?? []), path]);
  const resolved: string[] = [];
  let ambiguous = 0;
  for (const path of paths) {
    const matches = exact.has(path) ? [path] : byStem.get(path) ?? byStem.get(`${path}/index`) ?? [];
    if (matches.length > 1) ambiguous += 1;
    if (matches.length === 1) resolved.push(...matches);
  }
  return { paths: [...new Set(resolved)], ambiguous };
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
    const { paths, ambiguous } = resolveKnownPaths(await findFiles(api, target, kind, context.projectFiles), sameProject);
    const files = paths.map(relativePath => ({ projectId: target.projectId, relativePath }));
    const selected = new Set(context.selectedKeys);
    const fresh = files.filter(file => !selected.has(keyOf(file)));
    if (fresh.length > 0) context.select(fresh);
    return describeAdded(kind, target.relativePath, { found: files.length, added: fresh.length, ambiguous });
  } catch (error) {
    return desktopErrorMessage(error);
  }
};
