// apps/desktop/renderer/hooks/useDesktopWorkspace.ts
import { useEffect, useMemo, useState } from 'react';
import type { DesktopApi } from '../../DesktopApi';
import { buildCandidateTree, sortCandidateTree } from '../model/candidateTree';
import type { CandidateTreeNode, TreeSort } from '../model/candidateTree';
import { candidateKey } from '../model/tokenBudget';
import type { DesktopWorkspace } from '../types';
import { useWorkspaceRepositoryIndex } from './workspaceRepositoryIndex';
import { createInitialWorkspaceState, loadFavorites, type WorkspaceState } from './workspaceState';
import { refreshProjects } from './workspaceProjectActions';
import { browserConfirm, type ConfirmFn } from './handoffSafety';
import { useSessionRestore } from './useSessionRestore';
import { handoffParts } from './workspaceHandoffActions';
import { buildWorkspaceViewModel } from './workspacePanelBuilders';
import { estimateTokens } from '../../../../src/features/repository-context/domain/handoff/OutputSplitter';

const useFavoritesState = () => {
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<readonly string[]>(loadFavorites);

  const toggleFavorite = (projectId: string, relativePath: string): void => {
    const key = candidateKey(projectId, relativePath);
    setFavorites((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      localStorage.setItem('codeprep:favorites', JSON.stringify(next));
      return next;
    });
  };

  return { favorites, favoritesOnly, setFavoritesOnly, toggleFavorite };
};

const useProjectsPanelVisibility = (projects: WorkspaceState['projects']) => {
  const [isProjectsOpen, setIsProjectsOpen] = useState(true);
  const [hasCheckedProjects, setHasCheckedProjects] = useState(false);

  useEffect(() => {
    if (projects.length > 0 && !hasCheckedProjects) {
      setIsProjectsOpen(false);
      setHasCheckedProjects(true);
    }
  }, [projects, hasCheckedProjects]);

  return { isProjectsOpen, toggleProjects: () => setIsProjectsOpen((prev) => !prev) };
};

const useFilteredCandidateTree = (
  candidates: WorkspaceState['candidates'],
  projects: WorkspaceState['projects'],
  favorites: readonly string[],
  favoritesOnly: boolean,
  sortKey: TreeSort,
): readonly CandidateTreeNode[] => {
  const filteredCandidates = useMemo(() => {
    if (!favoritesOnly) return candidates;
    return candidates.filter((c) => favorites.includes(candidateKey(c.projectId, c.relativePath)));
  }, [candidates, favorites, favoritesOnly]);

  return useMemo(
    () => sortCandidateTree(buildCandidateTree(filteredCandidates, projects), sortKey),
    [filteredCandidates, projects, sortKey],
  );
};

export const useDesktopWorkspace = (api: DesktopApi, confirm: ConfirmFn = browserConfirm): DesktopWorkspace => {
  const [state, setState] = useState<WorkspaceState>(createInitialWorkspaceState);
  const [sortKey, setSortKey] = useState<TreeSort>('name');
  const { isProjectsOpen, toggleProjects } = useProjectsPanelVisibility(state.projects);
  const { favorites, favoritesOnly, setFavoritesOnly, toggleFavorite } = useFavoritesState();
  const indexInfo = useWorkspaceRepositoryIndex(api);
  useSessionRestore(state, setState);

  useEffect(() => { void refreshProjects(api, setState, state.useGitignore); }, [api, state.useGitignore]);

  const tree = useFilteredCandidateTree(state.candidates, state.projects, favorites, favoritesOnly, sortKey);
  const partTokenCounts = useMemo(
    () => handoffParts({ requestText: state.requestText, preview: state.preview, partTokenLimit: state.partTokenLimit }).map(estimateTokens),
    [state.requestText, state.preview, state.partTokenLimit],
  );

  return buildWorkspaceViewModel(api, state, setState, {
    confirm, partTokenCounts, tree, isProjectsOpen, toggleProjects,
    favorites, favoritesOnly, sortKey, setSortKey, toggleFavorite, setFavoritesOnly, indexInfo,
  });
};
