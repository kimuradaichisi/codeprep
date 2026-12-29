import type { BuildTaskContextInput, BuildTaskContextPorts, BuildTaskContextResult } from './taskContextPorts';
import type { Project } from '../../domain/Project';
import { createContextManifest } from '../../domain/context-pack/ContextManifest';
import { createCandidateFile } from '../../domain/CandidateFile';
import {
  validateAndGetFiles,
  findDependencies,
  findRelatedTests,
  collectRecommendations,
  findRepositoryRules,
  type DiscoveredContextItem,
} from './TaskContextExplorer';
import { assembleContextEntries } from './TaskContextAssembler';
import { fitPackToBudget } from './fitPackToBudget';
import { readPackContents } from './readPackContents';
import type { ContextEntry } from '../../domain/context-pack/ContextEntry';

import { createAdaptivePackPolicy, type AdaptivePackPolicy } from './AdaptiveContextStrategy';

export class BuildTaskContextUseCase {
  constructor(private readonly ports: BuildTaskContextPorts) {}

  async execute(input: BuildTaskContextInput): Promise<BuildTaskContextResult> {
    const { taskContext } = input;
    const project = await this.getProject(taskContext.projectId);
    const allFiles = await validateAndGetFiles(project, this.ports.files, taskContext.entryPoints);
    const policy = createAdaptivePackPolicy(input.strategy ?? 'standard');
    const { items, warnings } = await this.discoverAll(project, taskContext.entryPoints, allFiles, policy);

    const entries = assembleContextEntries(project.id, items, taskContext.entryPoints);
    const pack = await this.buildPack(project, entries, input);
    const manifest = createContextManifest(project.id, taskContext.task, taskContext.entryPoints, pack.entries, pack.budget, undefined, pack.omittedEntries);
    return { manifest, content: pack.content, warnings };
  }

  private async buildPack(project: Project, entries: readonly ContextEntry[], input: BuildTaskContextInput) {
    const { fileContent, formatter } = this.ports;
    const contents = await readPackContents(project, entries.map((e) => e.relativePath), fileContent);
    return fitPackToBudget({ entries, contents, formatter, limit: input.tokenLimit ?? 40000, renderHeader: input.renderHeader });
  }

  private async discoverAll(
    project: Project,
    entryPoints: readonly string[],
    allFiles: readonly { relativePath: string; size: number }[],
    policy: AdaptivePackPolicy
  ) {
    const targetItems = toTargetItems(project.id, entryPoints);
    const depItems = await findDependencies(project, entryPoints, allFiles, this.ports.fileContent, this.ports.dependencyScanner, policy.maxDependencies);
    const testItems = findRelatedTests(project, entryPoints, allFiles, policy.maxRelatedTests);
    const recs = policy.includeRecommendations ? await collectRecommendations(project, entryPoints, this.ports.recommendations) : { items: [], warnings: [] };
    const ruleItems = policy.includeRepositoryRules ? findRepositoryRules(project, allFiles) : [];
    return { items: [...targetItems, ...depItems, ...testItems, ...recs.items, ...ruleItems], warnings: recs.warnings };
  }

  private async getProject(projectId: string) {
    const projects = await this.ports.projects.getByIds([projectId]);
    const project = projects[0];
    if (!project) throw new Error(`Project not found: ${projectId}`);
    return project;
  }
}

const toTargetItems = (projectId: string, entryPoints: readonly string[]): readonly DiscoveredContextItem[] =>
  entryPoints.map(ep => ({
    candidate: createCandidateFile(projectId, ep, ['pathAffinity']),
    recommendationReasons: [],
  }));
