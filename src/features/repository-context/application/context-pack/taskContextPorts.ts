import type { TaskContext } from '../../domain/context-pack/TaskContext';
import type { ContextEntry } from '../../domain/context-pack/ContextEntry';
import type { ContextManifest } from '../../domain/context-pack/ContextManifest';
import type { AdaptivePackMode } from '../../domain/discovery/ContextConfidence';
import type { AnalysisWarning, ContextFormatterPort, FileContentPort, ProjectFilePort, ProjectRegistryPort, RecommendationSourcePorts } from '../ports';
import type { DependencyScanner } from '../../../engine/application/DependencyScanner';

export type BuildTaskContextInput = Readonly<{
  taskContext: TaskContext;
  tokenLimit?: number;
  strategy?: AdaptivePackMode;
  /** Text put before the file contents. It counts toward the token limit. */
  renderHeader?: (entries: readonly ContextEntry[]) => string;
}>;

export type BuildTaskContextResult = Readonly<{
  manifest: ContextManifest;
  /** The packed markdown. `manifest.budget` measures exactly this text. */
  content: string;
  warnings: readonly AnalysisWarning[];
}>;

export type BuildTaskContextPorts = Readonly<{
  projects: ProjectRegistryPort;
  files: ProjectFilePort;
  fileContent: FileContentPort;
  formatter: ContextFormatterPort;
  dependencyScanner?: DependencyScanner;
  recommendations?: RecommendationSourcePorts;
}>;
