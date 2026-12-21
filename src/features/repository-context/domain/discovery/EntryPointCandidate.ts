// src/features/repository-context/domain/EntryPointCandidate.ts
import type { ProjectId } from '../Project';

export const entryPointCandidateReasons = [
  'exactFilenameMatch',
  'filenameMatch',
  'pathMatch',
  'textMatch',
  'headingMatch',
  'symbolLikeMatch',
  'semanticMatch',
  'manualPin',
  'exactAnchorMatch',
  'exactSymbolMatch',
  'structuralReference',
  'relatedTestMatch',
  'relatedDocMatch',
  'pathAffinity',
  'lexicalMatch',
  'planningDocMatch',
  'comparisonDocMatch',
] as const;

export type EntryPointCandidateReason = (typeof entryPointCandidateReasons)[number];

export type EntryPointCandidateKind = 'code' | 'document' | 'other';

export type CandidateRole = 'IMPLEMENTATION' | 'TEST' | 'DOC' | 'CONFIG' | 'OTHER';

export type CandidateSource = 'deterministic' | 'semantic' | 'manual';

export type EntryPointCandidateEvidence = Readonly<{
  projectId: ProjectId;
  relativePath: string;
  reason: EntryPointCandidateReason;
  matchedTerm?: string;
}>;

export type EntryPointCandidate = Readonly<{
  projectId: ProjectId;
  relativePath: string;
  score: number;
  relevanceScore?: number;
  reasons: readonly EntryPointCandidateReason[];
  canonicalReasons?: readonly string[];
  matchedTerms: readonly string[];
  kind?: EntryPointCandidateKind;
  role?: CandidateRole;
  rank?: number;
  source?: CandidateSource;
}>;

export const isEntryPointCandidateReason = (value: unknown): value is EntryPointCandidateReason =>
  typeof value === 'string' && entryPointCandidateReasons.includes(value as EntryPointCandidateReason);

export const resolveCandidateKind = (relativePath: string): EntryPointCandidateKind => {
  const normalized = relativePath.toLowerCase();
  if (normalized.endsWith('.md') || normalized.endsWith('.txt') || normalized.endsWith('.markdown')) {
    return 'document';
  }
  if (/\.(ts|tsx|js|jsx|py|go|rs|java|c|cpp|cs|rb|php)$/.test(normalized)) {
    return 'code';
  }
  return 'other';
};

export const resolveCandidateRole = (relativePath: string): CandidateRole => {
  const lower = relativePath.toLowerCase();
  if (/\.(test|spec)\.[a-z0-9]+$/i.test(lower) || lower.includes('/__tests__/') || lower.startsWith('tests/')) {
    return 'TEST';
  }
  if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.startsWith('docs/')) {
    return 'DOC';
  }
  if (
    lower.endsWith('package.json') ||
    lower.endsWith('tsconfig.json') ||
    lower.includes('.config.') ||
    lower.endsWith('.lock')
  ) {
    return 'CONFIG';
  }
  if (resolveCandidateKind(relativePath) === 'code') {
    return 'IMPLEMENTATION';
  }
  return 'OTHER';
};

export const toCanonicalReasonName = (reason: EntryPointCandidateReason): string => {
  switch (reason) {
    case 'exactFilenameMatch':
    case 'exactAnchorMatch':
      return 'exact-anchor-match';
    case 'exactSymbolMatch':
      return 'exact-symbol-match';
    case 'symbolLikeMatch':
      return 'symbol-definition-match';
    case 'structuralReference':
      return 'structural-reference';
    case 'relatedTestMatch':
      return 'related-test';
    case 'relatedDocMatch':
      return 'related-doc';
    case 'headingMatch':
      return 'heading-match';
    case 'pathAffinity':
    case 'pathMatch':
      return 'path-affinity';
    case 'textMatch':
    case 'lexicalMatch':
      return 'lexical-match';
    case 'filenameMatch':
      return 'filename-match';
    case 'semanticMatch':
      return 'semantic-match';
    case 'manualPin':
      return 'manual-pin';
    case 'planningDocMatch':
      return 'planning-doc';
    case 'comparisonDocMatch':
      return 'comparison-doc';
  }
};

