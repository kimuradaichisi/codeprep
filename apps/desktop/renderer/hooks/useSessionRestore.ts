import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { candidateKey } from '../model/tokenBudget';
import { keepExistingKeys, loadSessionSnapshot, persistSessionSnapshot } from '../model/sessionState';
import type { WorkspaceState } from './workspaceState';

type SetState = Dispatch<SetStateAction<WorkspaceState>>;

export const useSessionRestore = (state: WorkspaceState, setState: SetState): void => {
  const restored = useRef(false);
  const { projectFiles, selectedKeys, requestKind, requestText, partTokenLimit, includeZipReadme, format } = state;

  useEffect(() => {
    if (restored.current || projectFiles.length === 0) return;
    restored.current = true;
    const saved = loadSessionSnapshot();
    const existing = new Set(projectFiles.map(file => candidateKey(file.projectId, file.relativePath)));
    setState(current => ({ ...current, ...saved, selectedKeys: keepExistingKeys(saved.selectedKeys ?? [], existing) }));
  }, [projectFiles, setState]);

  useEffect(() => {
    if (!restored.current) return;
    persistSessionSnapshot({ selectedKeys, requestKind, requestText, partTokenLimit, includeZipReadme, format });
  }, [selectedKeys, requestKind, requestText, partTokenLimit, includeZipReadme, format]);
};
