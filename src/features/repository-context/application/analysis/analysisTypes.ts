/*
 * Copyright 2026 CodePrep Contributors
 */
import type {
  CanonicalArtifactRole,
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
} from '../contract/CanonicalResultModel';

export type CanonicalConfidence = 'high' | 'medium' | 'low';

export type AnalysisTargetType = 'file' | 'symbol';

export type RelationDirection = 'outgoing' | 'incoming' | 'both';

export interface TargetLocationDto {
  readonly startLine?: number;
  readonly startCharacter?: number;
  readonly endLine?: number;
  readonly endCharacter?: number;
}

export interface ResolvedTargetDto {
  readonly targetType: AnalysisTargetType;
  readonly name: string;
  readonly path: string;
  readonly kind?: string;
  readonly artifactRole: CanonicalArtifactRole;
  readonly location?: TargetLocationDto;
}

export interface CanonicalRelationDto {
  readonly relationType: string;
  readonly direction: 'outgoing' | 'incoming';
  readonly sourcePath: string;
  readonly targetPath: string;
  readonly confidence: CanonicalConfidence;
  readonly evidence?: readonly CanonicalEvidenceDto[];
}

export interface InspectTargetInput {
  readonly targetType: AnalysisTargetType;
  readonly target: string;
  /** Optional declaring file path for symbol target (qualified target). */
  readonly file?: string;
  readonly workspace?: string;
  readonly limit?: number;
}

export interface CanonicalRepositoryRef {
  readonly id: string;
  readonly root: string;
  readonly rootPath?: string;
}

export interface InspectTargetResult {
  readonly schemaVersion: number;
  readonly ok: true;
  readonly repository: CanonicalRepositoryRef;
  readonly result: {
    readonly target: ResolvedTargetDto;
    readonly relations: readonly CanonicalRelationDto[];
    readonly evidence: readonly CanonicalEvidenceDto[];
    readonly related: readonly CanonicalCandidateDto[];
  };
  readonly warnings: readonly string[];
}

export interface RelatedTargetsInput {
  readonly targetType: AnalysisTargetType;
  readonly target: string;
  /** Optional declaring file path for symbol target (qualified target). */
  readonly file?: string;
  readonly direction?: RelationDirection;
  readonly relationTypes?: readonly string[];
  /** Ignored. Desktop still passes it; results always report 1. */
  readonly depth?: number;
  readonly limit?: number;
  readonly workspace?: string;
}

export interface RelatedTargetsResult {
  readonly schemaVersion: number;
  readonly ok: true;
  readonly repository: CanonicalRepositoryRef;
  readonly target: ResolvedTargetDto;
  readonly direction: RelationDirection;
  readonly depth: number;
  readonly count: number;
  readonly candidates: readonly CanonicalCandidateDto[];
  readonly warnings: readonly string[];
}

export interface ImpactAnalysisInput {
  readonly targetType: AnalysisTargetType;
  readonly target: string;
  /** Optional declaring file path for symbol target (qualified target). */
  readonly file?: string;
  readonly limit?: number;
  readonly workspace?: string;
}

export interface ImpactAnalysisResult {
  readonly schemaVersion: number;
  readonly ok: true;
  readonly repository: CanonicalRepositoryRef;
  readonly target: ResolvedTargetDto;
  readonly count: number;
  readonly impactCandidates: readonly CanonicalCandidateDto[];
  readonly warnings: readonly string[];
}
