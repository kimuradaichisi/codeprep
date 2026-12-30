// apps/desktop/TaskContextHandler.ts
import type { BuildTaskContextPorts, BuildTaskContextResult } from '../../src/features/repository-context/application/context-pack/taskContextPorts';
import { BuildTaskContextUseCase } from '../../src/features/repository-context/application/context-pack/BuildTaskContextUseCase';
import { formatContextManifest } from '../../src/features/repository-context/infrastructure/formatting/ContextManifestFormatter';
import type { ProjectRegistryStore } from '../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import type { AnalyzedCandidate } from '../../src/features/repository-context/application/ports';
import type { ContextEntry } from '../../src/features/repository-context/domain/context-pack/ContextEntry';
import type { Project } from '../../src/features/repository-context/domain/Project';
import type { AdaptivePackMode } from '../../src/features/repository-context/domain/discovery/ContextConfidence';
import type { BuildTaskContextRequest, DesktopTaskContextResult } from './DesktopApi';
import { createDesktopMainServices, type DesktopMainServices } from './DesktopComposition';
import { toBuildTaskContextRequest } from './TaskContextRequestParser';
import { resolveTaskContextStrategy } from './TaskContextStrategyResolver';
import { buildTaskContextPromptHeader } from './TaskContextPromptHeader';

export const handleBuildTaskContext = async (
  registry: ProjectRegistryStore,
  value: unknown,
  services: DesktopMainServices = createDesktopMainServices(),
): Promise<DesktopTaskContextResult> => {
  const request = toBuildTaskContextRequest(value);
  const project = await findProject(registry, request.projectId);
  const resolvedStrategy = await resolveTaskContextStrategy(registry, project, request.task, request.strategy, services);
  const result = await executeUseCase(project, registry, request, resolvedStrategy, services);
  const candidates = await toAnalyzedCandidates(project, result.manifest.entries, services);
  return formatResult(result, resolvedStrategy, candidates);
};


const findProject = async (registry: ProjectRegistryStore, projectId: string): Promise<Project> => {
  const projects = await registry.getByIds([projectId]);
  const project = projects[0];
  if (!project) throw new Error(`Project was not found: ${projectId}`);
  return project;
};

const executeUseCase = async (
  project: Project,
  registry: ProjectRegistryStore,
  request: BuildTaskContextRequest,
  strategy: AdaptivePackMode,
  services: DesktopMainServices,
): Promise<BuildTaskContextResult> => {
  const useCase = new BuildTaskContextUseCase(createTaskContextPorts(registry, services));
  return useCase.execute({
    taskContext: { projectId: project.id, task: request.task, entryPoints: request.entryPoints ?? [] },
    tokenLimit: request.tokenLimit,
    strategy,
    renderHeader: (entries) => buildTaskContextPromptHeader(request.task, strategy, entries),
  });
};

const formatResult = (
  result: BuildTaskContextResult,
  resolvedStrategy: AdaptivePackMode,
  candidates: readonly AnalyzedCandidate[],
): DesktopTaskContextResult => ({
  manifest: result.manifest,
  markdown: formatContextManifest(result.manifest),
  content: result.content,
  resolvedStrategy,
  candidates,
  warnings: Object.freeze(result.warnings.map(w => w.message)),
});

// Manifest entries carry no size; the renderer needs it for the Candidates totals.
const toAnalyzedCandidates = async (
  project: Project,
  entries: readonly ContextEntry[],
  services: DesktopMainServices,
): Promise<readonly AnalyzedCandidate[]> => Object.freeze(await Promise.all(
  entries.map(async entry => toAnalyzedCandidate(entry, await services.fileSize.getSize(project, entry.relativePath))),
));

const toAnalyzedCandidate = (entry: ContextEntry, size: number): AnalyzedCandidate => ({
  projectId: entry.projectId,
  relativePath: entry.relativePath,
  size,
  reasons: entry.candidateReasons.length > 0 ? entry.candidateReasons : ['pathAffinity'],
  recommendationReasons: entry.recommendationReasons,
  score: entry.score,
  excluded: false,
  packMode: entry.packMode,
  excerpts: entry.excerpts,
});

const createTaskContextPorts = (
  registry: ProjectRegistryStore,
  services: DesktopMainServices,
): BuildTaskContextPorts => ({
  projects: registry,
  files: services.files,
  fileContent: services.fileContent,
  formatter: services.formatter,
  dependencyScanner: services.dependencyScanner,
  recommendations: services.recommendations,
});
