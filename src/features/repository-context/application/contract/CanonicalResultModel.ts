// src/features/repository-context/application/contract/CanonicalResultModel.ts
/*
 * Copyright 2026 CodePrep Contributors
 */
import type { ContextConfidence, AdaptivePackMode } from '../../domain/discovery/ContextConfidence';
import type { ContextManifest } from '../../domain/context-pack/ContextManifest';

export type CanonicalArtifactRole = 'IMPLEMENTATION' | 'TEST' | 'DOC' | 'CONFIG' | 'OTHER';
export type CanonicalProjectionRole = 'PRIMARY' | 'SUPPORTING' | 'RECALL_RESERVE';
export type CanonicalCandidateSource = 'deterministic' | 'semantic' | 'manual';
export type CanonicalIndexState = 'ready' | 'missing' | 'error' | 'degraded';

export interface CanonicalRepositoryRef {
  readonly root: string;
  readonly revision?: string;
  readonly dirty?: boolean;
}

export interface CanonicalEvidenceDto {
  readonly id?: string;
  readonly kind: string;
  readonly path?: string;
  readonly relatedPath?: string;
  readonly relatedSymbol?: string;
  readonly score?: number;
  readonly detail?: string;
  readonly startLine?: number;
  readonly endLine?: number;
}

export interface CanonicalCandidateDto {
  readonly id?: string;
  readonly path: string;
  readonly relativePath: string;
  readonly score: number;
  readonly discoveryScore?: number;
  readonly relevanceScore: number;
  readonly rank?: number;
  readonly role?: CanonicalArtifactRole | string;
  readonly projectionRole?: CanonicalProjectionRole;
  readonly source?: CanonicalCandidateSource | string;
  readonly supportScore?: number;
  readonly reasons: readonly string[];
  readonly matchedTerms: readonly string[];
  readonly evidence: readonly CanonicalEvidenceDto[];
}


export interface CanonicalContextPackDto {
  readonly manifest: ContextManifest;
  readonly content: string;
  readonly warnings: readonly string[];
}

export interface CanonicalPublicEnvelope<T> {
  readonly schemaVersion: 1;
  readonly ok: boolean;
  readonly repository?: CanonicalRepositoryRef;
  readonly task?: string;
  readonly workspace?: string;
  readonly result: T;
  readonly warnings?: readonly string[];
}

export interface CanonicalPrepareResultPayload {
  readonly decision: string;
  readonly confidence: ContextConfidence;
  readonly requiresSelection: boolean;
  readonly strategy: AdaptivePackMode | string;
  readonly autoSelectedEntryPoints?: readonly string[];
  readonly candidates: readonly CanonicalCandidateDto[];
  readonly contextPack: CanonicalContextPackDto | null;
}

export interface CanonicalStatusResult {
  readonly schemaVersion: 1;
  readonly workspaceRoot: string;
  readonly workspaceBound: boolean;
  readonly repositoryIndex: CanonicalIndexState;
  readonly knowledgeIndex: CanonicalIndexState;
  readonly semanticIndex: CanonicalIndexState;
  readonly textSearch: 'ready' | 'missing' | 'error';
  readonly diagnostics: readonly string[];
}

export interface CanonicalErrorDetail {
  readonly code: string;
  readonly message: string;
  readonly suggestedAction?: string;
}

export interface CanonicalErrorEnvelope {
  readonly schemaVersion: 1;
  readonly ok: false;
  readonly error: CanonicalErrorDetail;
}
