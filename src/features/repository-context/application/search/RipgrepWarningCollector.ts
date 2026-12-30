/*
 * Copyright 2026 CodePrep Contributors
 */
import type { Project } from '../../domain/Project';
import type { AnalysisWarning, AnalysisWarningKind, RipgrepOutput, RipgrepPort, RipgrepResult } from '../ports';

/** Records search warnings of one execution, one entry per kind. Create a new instance per execute. */
export class RipgrepWarningCollector implements RipgrepPort {
  private readonly byKind = new Map<AnalysisWarningKind, AnalysisWarning>();

  public constructor(private readonly inner: RipgrepPort) {}

  public async search(
    project: Project,
    query: string,
    contextLines: number,
    output?: RipgrepOutput
  ): Promise<RipgrepResult> {
    try {
      const result = await this.inner.search(project, query, contextLines, output);
      this.record(result.warning);
      return result;
    } catch (error) {
      this.record({ kind: 'rgFailure', projectId: project.id, message: 'Ripgrep search could not be completed.' });
      throw error;
    }
  }

  public warnings(): readonly AnalysisWarning[] {
    return Object.freeze([...this.byKind.values()]);
  }

  private record(warning: AnalysisWarning | undefined): void {
    if (warning && !this.byKind.has(warning.kind)) this.byKind.set(warning.kind, warning);
  }
}
