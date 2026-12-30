// apps/desktop/DesktopAnalysisHandlers.ts
import { clipboard } from 'electron';
import { AnalyzeProjectsUseCase } from '../../src/features/repository-context/application/discovery/AnalyzeProjectsUseCase';
import { DiscoverFilesUseCase } from '../../src/features/repository-context/application/discovery/DiscoverFilesUseCase';
import { BuildDesktopContextUseCase } from '../../src/features/repository-context/application/context-pack/BuildDesktopContextUseCase';
import type { ProjectRegistryStore } from '../../src/features/repository-context/infrastructure/filesystem/ProjectRegistryStore';
import { createDesktopMainServices, type DesktopMainServices } from './DesktopComposition';
import { toAnalyzeInput, toDiscoverInput, toBuildInput } from './DesktopRequestParser';

export const handleAnalyzeProjects = async (
  registry: ProjectRegistryStore,
  value: unknown,
  services: DesktopMainServices = createDesktopMainServices(),
) =>
  new AnalyzeProjectsUseCase({
    projects: registry,
    ripgrep: services.ripgrep,
    gitMetadata: services.gitMetadata,
    fileContent: services.fileContent,
    fileSize: services.fileSize,
  }).analyze(toAnalyzeInput(value));

export const handleDiscoverFiles = async (
  registry: ProjectRegistryStore,
  value: unknown,
  services: DesktopMainServices = createDesktopMainServices(),
) =>
  new DiscoverFilesUseCase({
    projects: registry,
    ripgrep: services.ripgrep,
    gitMetadata: services.gitMetadata,
    files: services.files,
    clipboard: { readText: () => Promise.resolve(clipboard.readText()) },
    gitHistory: services.gitHistory,
    fileSize: services.fileSize,
    fileContent: services.fileContent,
    dependencyScanner: services.dependencyScanner,
    docGraph: services.docGraph,
    recommendations: services.recommendations,
  }).discover(toDiscoverInput(value));

export const handleGenerateOutput = async (
  registry: ProjectRegistryStore,
  value: unknown,
  services: DesktopMainServices = createDesktopMainServices(),
) => {
  const result = await new BuildDesktopContextUseCase({
    projects: registry,
    fileContent: services.fileContent,
    formatter: services.formatter,
    files: services.files,
  }).build(toBuildInput(value));
  return {
    preview: result.preview,
    warning: result.warnings.map((w) => w.message).join('\n') || undefined,
    manifest: result.manifest,
  };
};
