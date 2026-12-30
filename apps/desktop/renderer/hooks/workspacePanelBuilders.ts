// apps/desktop/renderer/hooks/workspacePanelBuilders.ts
import type { DesktopApi } from '../../DesktopApi';
import { toggleTreeNode as toggleNode } from '../model/candidateTree';
import type { CandidateTreeNode, TreeSort } from '../model/candidateTree';
import { candidateKey } from '../model/tokenBudget';
import type {
  CandidateTreeProps, DesktopPreviewTab, DesktopWorkspace, DiscoveryMode,
  OutputPanelProps, OutputTab, ProjectPanelProps, ScenarioPresetKind, SearchPanelProps,
} from '../types';
import type { ContextOutputFormat } from '../../../../src/features/repository-context/application/ports';
import type { PackMode } from '../../../../src/features/repository-context/domain/context-pack/PackMode';
import type { RecommendationSettings } from '../../../../src/features/repository-context/domain/context-pack/Recommendation';
import type { AdaptiveStrategyOverride } from '../../../../src/features/repository-context/domain/discovery/ContextConfidence';
import type { SearchRecipeKind } from '../../../../src/features/repository-context/domain/discovery/SearchRecipe';
import type { WorkspaceIndexState } from './workspaceRepositoryIndex';
import { update, type SetWorkspace, type WorkspaceState } from './workspaceState';
import { buildPresetPatch } from './workspacePresets';
import { handleDocGraphRelations } from './workspaceDocGraph';
import { analyze, cancelScan, chooseFolder, deleteProject, saveProject } from './workspaceProjectActions';
import { analyzeTask, copyPackContent, discoverEntryPoints, resetTaskContext, toggleEntryPointCandidate } from './workspaceTaskActions';
import { clearSearch, copy, generate, save, saveZip } from './workspaceOutputActions';
import { applyFileSelection } from './workspaceSelection';
import type { ConfirmFn } from './handoffSafety';
import { applyPartTokenLimit, applyRequestKind, copyPart } from './workspaceHandoffActions';

export type WorkspacePanelContext = Readonly<{
  tree: readonly CandidateTreeNode[];
  isProjectsOpen: boolean;
  toggleProjects: () => void;
  favorites: readonly string[];
  favoritesOnly: boolean;
  sortKey: TreeSort;
  setSortKey: (k: TreeSort) => void;
  toggleFavorite: (p: string, r: string) => void;
  setFavoritesOnly: (v: boolean) => void;
  indexInfo: WorkspaceIndexState;
  confirm: ConfirmFn;
  partTokenCounts: readonly number[];
}>;

const toggleTreeSelection = (
  api: DesktopApi, state: WorkspaceState, set: SetWorkspace, root: CandidateTreeNode, id: string,
): void => {
  const nextKeys = toggleNode(root, id, state.selectedKeys);
  update(set, { selectedKeys: nextKeys });
  const added = nextKeys.filter((k) => !state.selectedKeys.includes(k));
  if (added.length > 0 && state.includeRelatedDocs) void handleDocGraphRelations(api, set, added);
};

const updateFilePackMode = (
  state: WorkspaceState, set: SetWorkspace, projectId: string, relativePath: string, packMode: PackMode | undefined,
): void => {
  const targetKey = candidateKey(projectId, relativePath);
  update(set, {
    candidates: state.candidates.map((c) => (candidateKey(c.projectId, c.relativePath) === targetKey ? { ...c, packMode } : c)),
  });
};

const updateIncludeRelatedDocs = (
  api: DesktopApi, state: WorkspaceState, set: SetWorkspace, includeRelatedDocs: boolean,
): void => {
  update(set, { includeRelatedDocs });
  if (includeRelatedDocs) void handleDocGraphRelations(api, set, state.selectedKeys);
};

export const createWorkspaceActions = (api: DesktopApi, state: WorkspaceState, set: SetWorkspace, confirm: ConfirmFn) => ({
  project: {
    addProject: (p: string) => saveProject(api, set, p, state.useGitignore),
    chooseProjectFolder: () => chooseFolder(api, set, state.useGitignore),
    removeProject: (id: string) => deleteProject(api, set, id, state.useGitignore),
    cancelScan: () => cancelScan(api, set),
  },
  output: {
    generateOutput: () => generate(api, set, state),
    copyOutput: () => copy(api, set, state, confirm),
    saveOutput: () => save(api, set, state, confirm),
    saveFilesZip: () => saveZip(api, set, state, confirm),
    copyPart: (index: number) => copyPart(api, set, state, index, confirm),
  },
  analyze: (query = state.query) =>
    analyze(api, set, query, state.recipeKind, state.contextLines, state.projects, state.recommendationSettings),
  analyzeTask: () => analyzeTask(api, set, state),
  discoverEntryPoints: () => discoverEntryPoints(api, set, state),
  toggleEntryPointCandidate: (path: string) => toggleEntryPointCandidate(set, path),
  clearSearch: () => clearSearch(api, set, state.projects, state.useGitignore),
  toggleTreeNode: (root: CandidateTreeNode, id: string) => toggleTreeSelection(api, state, set, root, id),
  viewFile: (projectId: string, relativePath: string) => update(set, { activePreviewFile: { projectId, relativePath } }),
  closeFile: () => update(set, { activePreviewFile: undefined }),
  setFilePackMode: (p: string, r: string, m: PackMode | undefined) => updateFilePackMode(state, set, p, r, m),
  setPresetKind: (p: ScenarioPresetKind) => update(set, buildPresetPatch(p)),
  setIncludeRelatedDocs: (r: boolean) => updateIncludeRelatedDocs(api, state, set, r),
});

export type WorkspaceActions = ReturnType<typeof createWorkspaceActions>;

export const buildTreePanel = (
  state: WorkspaceState, set: SetWorkspace, ctx: WorkspacePanelContext, actions: WorkspaceActions,
): CandidateTreeProps => ({
  tree: ctx.tree,
  candidates: state.candidates,
  selectedKeys: state.selectedKeys,
  tokenLimit: state.tokenLimit,
  sortKey: ctx.sortKey,
  setSortKey: ctx.setSortKey,
  favorites: ctx.favorites,
  favoritesOnly: ctx.favoritesOnly,
  isLoading: state.isAnalyzing,
  toggleTreeNode: actions.toggleTreeNode,
  selectAll: () => update(set, { selectedKeys: state.candidates.map((c) => candidateKey(c.projectId, c.relativePath)) }),
  clearAll: () => update(set, { selectedKeys: [] }),
  viewFile: actions.viewFile,
  setFilePackMode: actions.setFilePackMode,
  setFavoritesOnly: ctx.setFavoritesOnly,
  toggleFavorite: ctx.toggleFavorite,
});

export const buildProjectPanel = (
  state: WorkspaceState, ctx: WorkspacePanelContext, actions: WorkspaceActions,
): ProjectPanelProps => ({
  projects: state.projects,
  projectNotice: state.projectNotice,
  isScanning: state.isScanningProject,
  scannedCount: state.scannedCount,
  ...ctx.indexInfo,
  ...actions.project,
});

const buildSearchInputState = (state: WorkspaceState) => ({
  discoveryMode: state.discoveryMode,
  taskInput: state.taskInput,
  entryPointInput: state.entryPointInput,
  tokenLimit: state.tokenLimit,
  recipeKind: state.recipeKind,
  query: state.query,
  contextLines: state.contextLines,
  searchNotice: state.searchNotice,
  presetKind: state.presetKind,
  useGitignore: state.useGitignore,
  recommendationSettings: state.recommendationSettings,
  isAnalyzing: state.isAnalyzing,
});

const buildSearchContextState = (state: WorkspaceState, ctx: WorkspacePanelContext) => ({
  entryPointCandidates: state.entryPointCandidates,
  enrichedCandidates: state.enrichedCandidates,
  confidence: state.confidence,
  suggestedPackStrategy: state.suggestedPackStrategy,
  adaptiveStrategy: state.adaptiveStrategy,
  isDiscoveringEntryPoints: state.isDiscoveringEntryPoints,
  workflowState: state.workflowState,
  packManifest: state.packManifest,
  packContent: state.packContent,
  resolvedStrategy: state.resolvedStrategy,
  preview: state.preview,
  activePreviewTab: state.activePreviewTab,
  indexStatus: ctx.indexInfo.indexStatus,
  semanticStatus: ctx.indexInfo.semanticStatus,
  knowledgeStatus: ctx.indexInfo.knowledgeStatus,
});

const buildSharedSearchSetters = (set: SetWorkspace, setPresetKind: (p: ScenarioPresetKind) => void) => ({
  setDiscoveryMode: (discoveryMode: DiscoveryMode) => update(set, { discoveryMode }),
  setTaskInput: (taskInput: string) => update(set, { taskInput }),
  setEntryPointInput: (entryPointInput: string) => update(set, { entryPointInput }),
  setRecipeKind: (recipeKind: SearchRecipeKind) => update(set, { recipeKind }),
  setQuery: (query: string) => update(set, { query }),
  setContextLines: (contextLines: number) => update(set, { contextLines }),
  setPresetKind,
  setUseGitignore: (useGitignore: boolean) => update(set, { useGitignore }),
  setRecommendationSettings: (recommendationSettings: RecommendationSettings) => update(set, { recommendationSettings }),
});

export const buildSearchPanel = (
  api: DesktopApi, state: WorkspaceState, set: SetWorkspace, ctx: WorkspacePanelContext, actions: WorkspaceActions,
): SearchPanelProps => ({
  ...buildSearchInputState(state),
  ...buildSearchContextState(state, ctx),
  ...buildSharedSearchSetters(set, actions.setPresetKind),
  setAdaptiveStrategy: (adaptiveStrategy: AdaptiveStrategyOverride) => update(set, { adaptiveStrategy }),
  setActivePreviewTab: (activePreviewTab: DesktopPreviewTab) => update(set, { activePreviewTab }),
  analyze: actions.analyze,
  analyzeTask: actions.analyzeTask,
  discoverEntryPoints: actions.discoverEntryPoints,
  toggleEntryPointCandidate: actions.toggleEntryPointCandidate,
  clearSearch: actions.clearSearch,
  copyPackContent: (format?: 'content' | 'markdown' | 'json') => copyPackContent(api, set, state, format, ctx.confirm),
  resetTaskContext: () => resetTaskContext(set),
  refreshIndex: ctx.indexInfo.refreshIndex,
});

const buildHandoffFields = (state: WorkspaceState, set: SetWorkspace, partTokenCounts: readonly number[]) => ({
  requestKind: state.requestKind,
  requestText: state.requestText,
  setRequestKind: (kind: WorkspaceState['requestKind']) => applyRequestKind(set, kind),
  setRequestText: (requestText: string) => update(set, { requestText }),
  partTokenLimit: state.partTokenLimit,
  setPartTokenLimit: (value: number) => applyPartTokenLimit(set, value),
  partTokenCounts,
  includeZipReadme: state.includeZipReadme,
  setIncludeZipReadme: (includeZipReadme: boolean) => update(set, { includeZipReadme }),
});

const buildOutputSetters = (set: SetWorkspace, setIncludeRelatedDocs: (value: boolean) => void) => ({
  setFormat: (format: ContextOutputFormat) => update(set, { format }),
  setPackMode: (packMode: PackMode) => update(set, { packMode }),
  setTokenLimit: (tokenLimit: number) => update(set, { tokenLimit }),
  setIncludeDependencies: (includeDependencies: boolean) => update(set, { includeDependencies }),
  setIncludeRelatedDocs,
  setAutoOptimize: (autoOptimize: boolean) => update(set, { autoOptimize }),
  setActiveTab: (activeTab: OutputTab) => update(set, { activeTab }),
});

export const buildOutputPanel = (
  state: WorkspaceState, set: SetWorkspace, ctx: WorkspacePanelContext, actions: WorkspaceActions,
): OutputPanelProps => ({
  ...buildHandoffFields(state, set, ctx.partTokenCounts),
  selectedFileCount: state.selectedKeys.length,
  format: state.format,
  packMode: state.packMode,
  tokenLimit: state.tokenLimit,
  preview: state.preview,
  outputNotice: state.outputNotice,
  includeDependencies: state.includeDependencies,
  includeRelatedDocs: state.includeRelatedDocs,
  autoOptimize: state.autoOptimize,
  activeTab: state.activeTab,
  isSaving: state.isSaving,
  isGenerating: state.isGenerating,
  ...buildOutputSetters(set, actions.setIncludeRelatedDocs),
  ...actions.output,
});

const pickRootContextFields = (ctx: WorkspacePanelContext) => ({
  tree: ctx.tree,
  isProjectsOpen: ctx.isProjectsOpen,
  favorites: ctx.favorites,
  favoritesOnly: ctx.favoritesOnly,
  sortKey: ctx.sortKey,
  setSortKey: ctx.setSortKey,
  toggleProjects: ctx.toggleProjects,
  toggleFavorite: ctx.toggleFavorite,
  setFavoritesOnly: ctx.setFavoritesOnly,
});

const pickRootWorkspaceActions = (actions: WorkspaceActions) => ({
  analyze: actions.analyze,
  analyzeTask: actions.analyzeTask,
  discoverEntryPoints: actions.discoverEntryPoints,
  toggleEntryPointCandidate: actions.toggleEntryPointCandidate,
  clearSearch: actions.clearSearch,
  toggleTreeNode: actions.toggleTreeNode,
  viewFile: actions.viewFile,
  closeFile: actions.closeFile,
  setFilePackMode: actions.setFilePackMode,
});

export const buildWorkspaceViewModel = (
  api: DesktopApi, state: WorkspaceState, set: SetWorkspace, ctx: WorkspacePanelContext,
): DesktopWorkspace => {
  const actions = createWorkspaceActions(api, state, set, ctx.confirm);
  return {
    ...state,
    ...buildSharedSearchSetters(set, actions.setPresetKind),
    ...buildOutputSetters(set, actions.setIncludeRelatedDocs),
    ...actions.project,
    ...actions.output,
    ...pickRootWorkspaceActions(actions),
    ...pickRootContextFields(ctx),
    selectFiles: (files, mode) => set((current) => applyFileSelection(current, files, mode)),
    projectPanel: buildProjectPanel(state, ctx, actions),
    searchPanel: buildSearchPanel(api, state, set, ctx, actions),
    treePanel: buildTreePanel(state, set, ctx, actions),
    outputPanel: buildOutputPanel(state, set, ctx, actions),
  };
};
