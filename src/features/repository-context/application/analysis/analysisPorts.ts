/*
 * Copyright 2026 CodePrep Contributors
 */
import type { Project } from '../../domain/Project';
import type { ProjectFilePort, FileContentPort } from '../ports';
import type { DependencyScanner } from '../../../engine/application/DependencyScanner';
import type { RipgrepClient } from '../../infrastructure/search/RipgrepClient';
import type { GitCoChangeClient } from '../../infrastructure/git/GitCoChangeClient';

export interface RepositoryAnalysisPorts {
  readonly project: Project;
  readonly filesPort: ProjectFilePort;
  readonly fileContentPort: FileContentPort;
  readonly dependencyScanner?: DependencyScanner;
  readonly ripgrep?: RipgrepClient;
  readonly gitCoChange?: GitCoChangeClient;
}
