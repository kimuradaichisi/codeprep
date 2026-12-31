// apps/desktop/EntryPointDiscoveryHandler.ts
import { readProjectFileHead } from '../../src/features/repository-context/infrastructure/filesystem/ProjectFileContentReader';
import { DiscoverEntryPointCandidatesUseCase } from '../../src/features/repository-context/application/discovery/DiscoverEntryPointCandidatesUseCase';
import type { DiscoverEntryPointCandidatesPorts } from '../../src/features/repository-context/application/discovery/entryPointCandidatePorts';
import type { ProjectRegistryStore } from '../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import type { EntryPointCandidate } from '../../src/features/repository-context/domain/discovery/EntryPointCandidate';
import type { EnrichedEntryPointCandidate } from '../../src/features/repository-context/domain/discovery/CandidateEvidence';
import { EnrichEntryPointCandidatesUseCase } from '../../src/features/repository-context/application/discovery/EnrichEntryPointCandidatesUseCase';
import { confidenceRecommendations } from '../../src/features/repository-context/application/discovery/confidenceRecommendations';
import type { CandidateEvidencePorts } from '../../src/features/repository-context/application/discovery/candidateEvidencePorts';
import { JUDGED_CANDIDATES } from '../../src/features/repository-context/domain/discovery/ContextConfidence';
import { evaluateContextConfidence } from '../../src/features/repository-context/domain/discovery/ContextConfidenceEvaluator';
import { isSearchUnavailable, toPublicWarnings } from '../../src/features/repository-context/application/contract/searchWarnings';
import { resolveAdaptivePackMode } from '../../src/features/repository-context/application/context-pack/AdaptiveContextStrategy';
import type { DiscoverEntryPointCandidatesResponse } from './DesktopApi';
import { createDesktopMainServices, type DesktopMainServices } from './DesktopComposition';
import { toDiscoverEntryPointCandidatesRequest } from './TaskContextRequestParser';

export const handleDiscoverEntryPointCandidates = async (
  registry: ProjectRegistryStore,
  value: unknown,
  services: DesktopMainServices = createDesktopMainServices(),
): Promise<DiscoverEntryPointCandidatesResponse> => {
  const request = toDiscoverEntryPointCandidatesRequest(value);
  const projects = await registry.getByIds([request.projectId]);
  if (!projects[0]) throw new Error(`Project was not found: ${request.projectId}`);

  const ports = createDiscoveryPorts(registry, services);
  const result = await new DiscoverEntryPointCandidatesUseCase(ports).execute({
    task: request.task,
    projectIds: [request.projectId],
    // Confidence is judged on no fewer candidates than the other interfaces use.
    maxCandidates: request.maxCandidates && Math.max(request.maxCandidates, JUDGED_CANDIDATES),
    manualPinnedPaths: request.manualPinnedPaths,
  });

  const enriched = await tryEnrichCandidates(registry, result.candidates, request.task, request.projectId, services);
  const searchUnavailable = isSearchUnavailable(result.warnings);
  const confidence = enriched ? evaluateContextConfidence({ candidates: enriched, searchUnavailable, topOfBothRankings: result.topOfBothRankings }) : undefined;
  const suggestedPackStrategy = confidence ? resolveAdaptivePackMode(confidence) : undefined;

  return Object.freeze({
    candidates: result.candidates.slice(0, request.maxCandidates),
    enrichedCandidates: enriched?.slice(0, request.maxCandidates),
    confidence,
    suggestedPackStrategy,
    terms: result.terms,
    warnings: toPublicWarnings(result.warnings),
  });
};

const tryEnrichCandidates = async (
  registry: ProjectRegistryStore,
  candidates: readonly EntryPointCandidate[],
  task: string,
  projectId: string,
  services: DesktopMainServices,
): Promise<readonly EnrichedEntryPointCandidate[] | undefined> => {
  try {
    const ports = createEnrichmentPorts(registry, services);
    return await new EnrichEntryPointCandidatesUseCase(ports).execute({
      task,
      projectIds: [projectId],
      candidates,
    });
  } catch {
    return undefined;
  }
};

export const createDiscoveryPorts = (
  registry: ProjectRegistryStore,
  services: DesktopMainServices = createDesktopMainServices(),
): DiscoverEntryPointCandidatesPorts => ({
  projects: registry,
  files: services.files,
  ripgrep: services.ripgrep,
  fileContent: services.fileContent,
  fileHead: { readHead: readProjectFileHead },
});

export const createEnrichmentPorts = (
  registry: ProjectRegistryStore,
  services: DesktopMainServices = createDesktopMainServices(),
): CandidateEvidencePorts => ({
  projects: registry,
  files: services.files,
  fileContent: services.fileContent,
  dependencyScanner: services.dependencyScanner,
  recommendations: confidenceRecommendations(services.recommendations.gitCoChange),
});
