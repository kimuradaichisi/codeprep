import { useMemo, useState } from 'react';
import type { DesktopApi } from '../../DesktopApi';
import type { AnalyzedCandidate } from '../../../../src/features/repository-context/application/ports';
import type { Project } from '../../../../src/features/repository-context/domain/Project';
import type { FileRef } from '../../../../src/features/repository-context/domain/selection/PathReferenceMatcher';
import { candidateKey } from '../model/tokenBudget';
import {
  loadSelectionSets, normalizeSetName, persistSelectionSets, removeSelectionSet, upsertSelectionSet, type SelectionSet,
} from '../model/selectionSets';
import { selectFromText, selectGitChanges, suggestTestFiles, toFileRefs } from './selectionToolActions';
import { keyToFileRef, type SelectionMode } from './workspaceSelection';
import { addRelatedFiles, type RelatedKind } from './relatedFilesActions';
import { summarizeSelection, type SelectionBreakdown } from '../model/selectionBreakdown';
import { useSelectionNotice } from './useSelectionNotice';

export type SelectionSource = Readonly<{
  projects: readonly Project[];
  projectFiles: readonly AnalyzedCandidate[];
  selectedKeys: readonly string[];
  selectFiles(files: readonly FileRef[], mode: SelectionMode): void;
  isAnalyzing?: boolean;
  isDiscoveringEntryPoints?: boolean;
}>;

export type SelectionToolsProps = Readonly<{
  pasteText: string; setPasteText(value: string): void;
  baseRef: string; setBaseRef(value: string): void;
  notice: string | undefined; isBusy: boolean;
  testSuggestionCount: number; setNames: readonly string[];
  breakdown: SelectionBreakdown;
  findRelated(projectId: string, relativePath: string, kind: RelatedKind): Promise<void>;
  selectFromText(mode: SelectionMode): void;
  selectGitChanges(mode: 'working' | 'base'): Promise<void>;
  addSuggestedTests(): void;
  saveSet(name: string): void; loadSet(name: string, mode: SelectionMode): void; deleteSet(name: string): void;
}>;

export const useSelectionTools = (api: DesktopApi, source: SelectionSource): SelectionToolsProps => {
  const [pasteText, setPasteText] = useState('');
  const [baseRef, setBaseRef] = useState('');
  const isSearching = Boolean(source.isAnalyzing || source.isDiscoveringEntryPoints);
  const { notice, setNotice, setSelectionNotice } = useSelectionNotice(source.selectedKeys, isSearching);
  const [isBusy, setIsBusy] = useState(false);
  const files = useMemo(() => toFileRefs(source.projectFiles), [source.projectFiles]);
  const suggestions = useMemo(() => suggestTestFiles(source.selectedKeys, files), [source.selectedKeys, files]);
  const sets = useSelectionSets(source, files, setNotice, setSelectionNotice);
  const breakdown = useMemo(() => summarizeSelection(source.projectFiles, source.selectedKeys), [source.projectFiles, source.selectedKeys]);
  const findRelated = async (projectId: string, relativePath: string, kind: RelatedKind): Promise<void> => {
    setSelectionNotice(await addRelatedFiles(api, { projectId, relativePath }, kind, {
      projectFiles: files, selectedKeys: source.selectedKeys, select: f => source.selectFiles(f, 'add'),
    }));
  };
  const runGit = async (mode: 'working' | 'base'): Promise<void> => {
    setIsBusy(true);
    const request = mode === 'base' && baseRef.trim() ? { mode, baseRef: baseRef.trim() } : { mode };
    try { setSelectionNotice(await selectGitChanges(api, source.projects, files, request, f => source.selectFiles(f, 'replace'))); }
    finally { setIsBusy(false); }
  };
  return {
    pasteText, setPasteText, baseRef, setBaseRef, notice, isBusy, testSuggestionCount: suggestions.length, breakdown, findRelated,
    selectFromText: mode => setSelectionNotice(selectFromText(pasteText, files, f => source.selectFiles(f, mode))),
    selectGitChanges: runGit,
    addSuggestedTests: () => { source.selectFiles(suggestions, 'add'); setSelectionNotice(`Added ${suggestions.length} test files.`); },
    ...sets,
  };
};

type SetActions = Pick<SelectionToolsProps, 'setNames' | 'saveSet' | 'loadSet' | 'deleteSet'>;

const useSelectionSets = (
  source: SelectionSource, files: readonly FileRef[],
  setNotice: (n: string) => void, setSelectionNotice: (n: string) => void,
): SetActions => {
  const [sets, setSets] = useState<readonly SelectionSet[]>(() => loadSelectionSets());
  const store = (next: readonly SelectionSet[], done: string): void => {
    setSets(next);
    setNotice(persistSelectionSets(next) ? done : 'Selection sets could not be saved to local storage.');
  };
  return {
    setNames: sets.map(set => set.name),
    saveSet: rawName => {
      const name = normalizeSetName(rawName);
      if (!name) return setNotice('Enter a name for the selection set.');
      if (source.selectedKeys.length === 0) return setNotice('Select files before saving a set.');
      store(upsertSelectionSet(sets, name, source.selectedKeys, new Date()), `Saved set "${name}" (${source.selectedKeys.length} files).`);
    },
    loadSet: (name, mode) => setSelectionNotice(loadSet(sets.find(set => set.name === name), files, f => source.selectFiles(f, mode))),
    deleteSet: name => store(removeSelectionSet(sets, name), `Deleted set "${name}".`),
  };
};

const loadSet = (set: SelectionSet | undefined, files: readonly FileRef[], select: (f: readonly FileRef[]) => void): string => {
  if (!set) return 'Choose a selection set.';
  const known = new Set(files.map(file => candidateKey(file.projectId, file.relativePath)));
  const refs = set.keys.filter(key => known.has(key)).flatMap(key => keyToFileRef(key) ?? []);
  if (refs.length > 0) select(refs);
  const missing = set.keys.length - refs.length;
  return `Loaded set "${set.name}": ${refs.length} files${missing > 0 ? ` (${missing} no longer exist)` : ''}.`;
};
