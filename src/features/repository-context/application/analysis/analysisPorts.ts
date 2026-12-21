/*
 * Copyright 2026 CodePrep Contributors
 */
import type { Project } from '../../domain/Project';
import type {
  ProjectFilePort,
  FileContentPort,
  RipgrepPort,
  RecommendationSourcePort,
} from '../ports';
import type { DependencyScanner } from '../../../engine/application/DependencyScanner';

export interface RepositoryAnalysisPorts {
  readonly project: Project;
  readonly filesPort: ProjectFilePort;
  readonly fileContentPort: FileContentPort;
  readonly dependencyScanner?: DependencyScanner;
  readonly ripgrep?: RipgrepPort;
  readonly gitCoChange?: RecommendationSourcePort;
}
