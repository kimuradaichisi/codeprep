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
  /** Without it references are judged on the matched lines alone. */
  readonly moduleStatements?: ModuleStatementPort;
}

/**
 * One `import` or `export ... from` statement, written on one line whatever its layout in the file.
 * `export { a }` of an imported name is written as the `export ... from` it amounts to.
 */
export type ModuleStatement = Readonly<{ startLine: number; content: string }>;

/** What a file's own export of a name hands on: `from` is the module it came from, if another. */
export type ExportOrigin = Readonly<{ from?: string; name: string }>;

export interface ModuleStatementPort {
  /** Nothing when the file is not TypeScript or JavaScript, is too large, or cannot be read. */
  read(project: Project, relativePath: string): Promise<readonly ModuleStatement[]>;
  /** How the file itself exports `name`, apart from `export *`. Nothing when it does not, or cannot be read. */
  ownExport(project: Project, relativePath: string, name: string): Promise<ExportOrigin | undefined>;
}
