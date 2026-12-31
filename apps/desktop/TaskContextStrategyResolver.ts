// apps/desktop/TaskContextStrategyResolver.ts
import type { AdaptiveStrategyOverride, AdaptivePackMode } from '../../src/features/repository-context/domain/discovery/ContextConfidence';
import type { ProjectRegistryStore } from '../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import type { Project } from '../../src/features/repository-context/domain/Project';
import { DiscoverEntryPointCandidatesUseCase } from '../../src/features/repository-context/application/discovery/DiscoverEntryPointCandidatesUseCase';
import { EnrichEntryPointCandidatesUseCase } from '../../src/features/repository-context/application/discovery/EnrichEntryPointCandidatesUseCase';
import { evaluateContextConfidence } from '../../src/features/repository-context/domain/discovery/ContextConfidenceEvaluator';
import { isSearchUnavailable } from '../../src/features/repository-context/application/contract/searchWarnings';
import { resolveAdaptivePackMode } from '../../src/features/repository-context/application/context-pack/AdaptiveContextStrategy';
import { createDesktopMainServices, type DesktopMainServices } from './DesktopComposition';
import { createDiscoveryPorts, createEnrichmentPorts } from './EntryPointDiscoveryHandler';

export const resolveTaskContextStrategy = async (
  registry: ProjectRegistryStore,
  project: Project,
  task: string,
  strategy?: AdaptiveStrategyOverride,
  services: DesktopMainServices = createDesktopMainServices(),
): Promise<AdaptivePackMode> => {
  if (strategy && strategy !== 'auto') return strategy;
  const discUseCase = new DiscoverEntryPointCandidatesUseCase(createDiscoveryPorts(registry, services));
  const enrichUseCase = new EnrichEntryPointCandidatesUseCase(createEnrichmentPorts(registry, services));

  const disc = await discUseCase.execute({ task, projectIds: [project.id], maxCandidates: 10 });
  const enriched = await enrichUseCase.execute({
    task,
    projectIds: [project.id],
    candidates: disc.candidates,
    options: { enrichTopN: 5 },
  });
  const confidence = evaluateContextConfidence({ candidates: enriched, searchUnavailable: isSearchUnavailable(disc.warnings), topOfBothRankings: disc.topOfBothRankings });
  return resolveAdaptivePackMode(confidence);
};
