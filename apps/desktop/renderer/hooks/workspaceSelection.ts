import type { AnalyzedCandidate } from '../../../../src/features/repository-context/application/ports';
import type { FileRef } from '../../../../src/features/repository-context/domain/selection/PathReferenceMatcher';
import { candidateKey } from '../model/tokenBudget';
import type { WorkspaceState } from './workspaceState';

export type SelectionMode = 'add' | 'replace';

const keyOf = (file: FileRef): string => candidateKey(file.projectId, file.relativePath);

const toCandidate = (file: FileRef, projectFiles: ReadonlyMap<string, AnalyzedCandidate>): AnalyzedCandidate =>
  projectFiles.get(keyOf(file)) ?? {
    projectId: file.projectId,
    relativePath: file.relativePath.replace(/\\/g, '/'),
    reasons: ['pathAffinity'],
    excluded: false,
    score: 0,
  };

export const applyFileSelection = (
  current: WorkspaceState,
  files: readonly FileRef[],
  mode: SelectionMode,
): WorkspaceState => {
  const known = new Set(current.candidates.map(keyOf));
  const projectFiles = new Map(current.projectFiles.map(file => [keyOf(file), file]));
  const additions = uniqueByKey(files.filter(file => !known.has(keyOf(file))))
    .map(file => toCandidate(file, projectFiles));
  const base = mode === 'replace' ? [] : current.selectedKeys;
  return {
    ...current,
    candidates: [...current.candidates, ...additions],
    selectedKeys: [...new Set([...base, ...files.map(keyOf)])],
  };
};

const uniqueByKey = (files: readonly FileRef[]): readonly FileRef[] => {
  const seen = new Set<string>();
  return files.filter(file => {
    const key = keyOf(file);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const keyToFileRef = (key: string): FileRef | undefined => {
  const separator = key.indexOf(':');
  if (separator <= 0 || separator === key.length - 1) return undefined;
  return { projectId: key.slice(0, separator), relativePath: key.slice(separator + 1) };
};
