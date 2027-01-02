// src/features/repository-context/application/TextCandidateSource.ts
import type { Project } from '../../domain/Project';
import { escapeRegExp } from '../analysis/namePattern';
import type { EntryPointCandidateEvidence } from '../../domain/discovery/EntryPointCandidate';
import type { EntryPointCandidateSource } from './entryPointCandidatePorts';
import type { RipgrepPort } from '../ports';
import { mapWithLimit } from './mapWithLimit';
import { SEARCHES_AT_A_TIME } from './searchConcurrency';

export class TextCandidateSource implements EntryPointCandidateSource {
  constructor(private readonly ripgrep?: RipgrepPort) {}

  async discover(project: Project, terms: readonly string[]): Promise<readonly EntryPointCandidateEvidence[]> {
    if (!this.ripgrep || terms.length === 0) return Object.freeze([]);

    // Each term collects into its own list, so the order is that of the terms, not of the searches.
    const perTerm = await mapWithLimit(terms, SEARCHES_AT_A_TIME, async (term) => {
      const evidences: EntryPointCandidateEvidence[] = [];
      await this.searchSingleTerm(project, term, evidences);
      return evidences;
    });
    return Object.freeze(perTerm.flat());
  }

  private async searchSingleTerm(
    project: Project,
    term: string,
    out: EntryPointCandidateEvidence[]
  ): Promise<void> {
    try {
      // A term is words taken from the request, never a pattern: code such as `{id}` is searched as written.
      const result = await this.ripgrep!.search(project, escapeRegExp(term), 0, 'files');
      this.collectMatches(project.id, term, result.matches, out);
    } catch {
      // Partial failure tolerance
    }
  }

  private collectMatches(
    projectId: string,
    term: string,
    matches: readonly { relativePath: string }[],
    out: EntryPointCandidateEvidence[]
  ): void {
    for (const match of matches) {
      out.push({ projectId, relativePath: match.relativePath, reason: 'textMatch', matchedTerm: term });
    }
  }
}
