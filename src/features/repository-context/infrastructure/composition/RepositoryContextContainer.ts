/*
 * Copyright 2026 CodePrep Contributors
 */
import { DEFAULT_EXCLUDED_PATTERNS } from '../../../../shared/filesystem/defaultExcludes';
import { join } from 'path';
import type { Project } from '../../domain/Project';
import { DiscoverEntryPointCandidatesUseCase } from '../../application/discovery/DiscoverEntryPointCandidatesUseCase';
import { EnrichEntryPointCandidatesUseCase } from '../../application/discovery/EnrichEntryPointCandidatesUseCase';
import { confidenceRecommendations } from '../../application/discovery/confidenceRecommendations';
import { BuildTaskContextUseCase } from '../../application/context-pack/BuildTaskContextUseCase';
import { PrepareTaskContextUseCase } from '../../application/context-pack/PrepareTaskContextUseCase';
import { SemanticEntryPointCandidateSource } from '../../application/discovery/SemanticEntryPointCandidateSource';
import { SemanticSearchUseCase } from '../../application/indexing/SemanticSearchUseCase';
import { HttpEmbeddingAdapter } from '../embedding/HttpEmbeddingAdapter';
import { DependencyScanner } from '../../../engine/application/DependencyScanner';
import { DesktopContextFormatter } from '../formatting/DesktopContextFormatter';
import { listProjectFiles } from '../filesystem/ProjectFileTree';
import { JsonStructuredKnowledgeIndexStore } from '../filesystem/JsonStructuredKnowledgeIndexStore';
import { JsonSemanticIndexStore } from '../filesystem/JsonSemanticIndexStore';
import { GitCoChangeClient } from '../git/GitCoChangeClient';
import { RipgrepClient } from '../search/RipgrepClient';
import { RipgrepProbe } from '../search/RipgrepProbe';
import { TypeScriptModuleStatements } from '../code/TypeScriptModuleStatements';
import { canReadProjectFile, readProjectFile, readProjectFileHead } from '../filesystem/ProjectFileContentReader';
import type { ProjectRegistryPort, ProjectFilePort, FileContentPort, TextSearchProbePort } from '../../application/ports';
import { sanitizeWorkspacePath } from '../security/workspacePathSanitizer';

import {
  InspectRepositoryTargetUseCase,
  RelatedRepositoryTargetsUseCase,
  AnalyzeImpactUseCase,
} from '../../application/analysis';

export interface RepositoryContextContainer {
  readonly project: Project;
  readonly discoverUseCase: DiscoverEntryPointCandidatesUseCase;
  readonly enrichUseCase: EnrichEntryPointCandidatesUseCase;
  readonly buildContextUseCase: BuildTaskContextUseCase;
  readonly prepareContextUseCase: PrepareTaskContextUseCase;
  readonly inspectUseCase: InspectRepositoryTargetUseCase;
  readonly relatedUseCase: RelatedRepositoryTargetsUseCase;
  readonly impactUseCase: AnalyzeImpactUseCase;
  readonly formatter: DesktopContextFormatter;
  readonly fileContentPort: FileContentPort;
  readonly structuredKnowledgeStore: JsonStructuredKnowledgeIndexStore;
  readonly semanticStore: JsonSemanticIndexStore;
  readonly embeddingAdapter: HttpEmbeddingAdapter;
  readonly filesPort: ProjectFilePort;
  readonly textSearchProbe: TextSearchProbePort;
}

function createFsPorts(): { files: ProjectFilePort; content: FileContentPort } {
  return {
    files: { list: async (p) => (await listProjectFiles(p.rootPath, true)).map((rel) => ({ relativePath: rel, size: 100 })) },
    content: { canRead: async (p, rel) => canReadProjectFile(p, rel), read: async (p, rel) => readProjectFile(p, rel) },
  };
}

function createUseCases(p: Project, reg: ProjectRegistryPort, f: ProjectFilePort, c: FileContentPort, dir: string, formatter: DesktopContextFormatter) {
  const kStore = new JsonStructuredKnowledgeIndexStore(dir);
  const sStore = new JsonSemanticIndexStore(dir);
  const embedAdapter = new HttpEmbeddingAdapter();
  const searchUseCase = new SemanticSearchUseCase(embedAdapter, sStore);
  const semanticSource = new SemanticEntryPointCandidateSource(searchUseCase, p.id);
  const scanner = new DependencyScanner();
  const ripgrep = new RipgrepClient();
  const gitCoChange = new GitCoChangeClient();
  const discoverUseCase = new DiscoverEntryPointCandidatesUseCase({ projects: reg, files: f, fileContent: c, fileHead: { readHead: readProjectFileHead }, ripgrep, customSources: [semanticSource] });
  const enrichUseCase = new EnrichEntryPointCandidatesUseCase({ projects: reg, files: f, fileContent: c, dependencyScanner: scanner, recommendations: confidenceRecommendations(gitCoChange), knowledgeIndexStore: kStore });
  const buildContextUseCase = new BuildTaskContextUseCase({ projects: reg, files: f, fileContent: c, formatter, dependencyScanner: scanner });
  const analysisPorts = { project: p, filesPort: f, fileContentPort: c, dependencyScanner: scanner, ripgrep, gitCoChange, moduleStatements: new TypeScriptModuleStatements() };
  const inspectUseCase = new InspectRepositoryTargetUseCase(analysisPorts);
  const relatedUseCase = new RelatedRepositoryTargetsUseCase(analysisPorts);
  const impactUseCase = new AnalyzeImpactUseCase(analysisPorts);
  return { kStore, sStore, embedAdapter, discoverUseCase, enrichUseCase, buildContextUseCase, inspectUseCase, relatedUseCase, impactUseCase };
}

export function createRepositoryContextContainer(workspaceRootRaw: string, projectId = 'workspace'): RepositoryContextContainer {
  const root = sanitizeWorkspacePath(workspaceRootRaw);
  const project: Project = {
    id: projectId,
    name: 'Bound Workspace',
    rootPath: root,
    // ripgrep does not walk these. '.git' is named too: in a linked worktree it is a file.
    excludePatterns: [...DEFAULT_EXCLUDED_PATTERNS, '.git'],
  };
  const registry: ProjectRegistryPort = { getByIds: async (ids) => ids.includes(project.id) ? [project] : [] };
  const { files, content } = createFsPorts();
  const formatter = new DesktopContextFormatter();
  const uc = createUseCases(project, registry, files, content, join(root, '.codeprep'), formatter);
  const prepareContextUseCase = new PrepareTaskContextUseCase({
    project,
    discoverUseCase: uc.discoverUseCase,
    enrichUseCase: uc.enrichUseCase,
    buildContextUseCase: uc.buildContextUseCase,
  });
  return {
    project, discoverUseCase: uc.discoverUseCase, enrichUseCase: uc.enrichUseCase,
    buildContextUseCase: uc.buildContextUseCase, prepareContextUseCase,
    inspectUseCase: uc.inspectUseCase, relatedUseCase: uc.relatedUseCase, impactUseCase: uc.impactUseCase,
    formatter, fileContentPort: content, structuredKnowledgeStore: uc.kStore, semanticStore: uc.sStore,
    embeddingAdapter: uc.embedAdapter, filesPort: files, textSearchProbe: new RipgrepProbe(undefined, root),
  };
}
