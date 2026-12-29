/*
 * Copyright 2026 CodePrep Contributors
 */
import type {
  CanonicalCandidateDto,
  CanonicalEvidenceDto,
} from '../contract/CanonicalResultModel';
import type { CanonicalRelationDto } from './analysisTypes';

const ROLE_PRIORITY: Record<string, number> = {
  IMPLEMENTATION: 5,
  TEST: 4,
  CONFIG: 3,
  DOC: 2,
  OTHER: 1,
};

export function compareStringCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareCandidatesDeterministically(
  a: CanonicalCandidateDto,
  b: CanonicalCandidateDto,
  comparePaths: (a: string, b: string) => number = compareStringCodePoint
): number {
  if (b.score !== a.score) return b.score - a.score;
  const aRole = a.role ? (ROLE_PRIORITY[a.role] ?? 0) : 0;
  const bRole = b.role ? (ROLE_PRIORITY[b.role] ?? 0) : 0;
  if (bRole !== aRole) return bRole - aRole;
  const pathCmp = comparePaths(a.path ?? '', b.path ?? '');
  if (pathCmp !== 0) return pathCmp;
  return compareStringCodePoint(a.id ?? '', b.id ?? '');
}

export function compareRelationsDeterministically(
  a: CanonicalRelationDto,
  b: CanonicalRelationDto
): number {
  const typeCmp = compareStringCodePoint(a.relationType, b.relationType);
  if (typeCmp !== 0) return typeCmp;
  const srcCmp = compareStringCodePoint(a.sourcePath, b.sourcePath);
  if (srcCmp !== 0) return srcCmp;
  return compareStringCodePoint(a.targetPath, b.targetPath);
}

export function compareEvidenceDeterministically(
  a: CanonicalEvidenceDto,
  b: CanonicalEvidenceDto
): number {
  const pathCmp = compareStringCodePoint(a.path ?? '', b.path ?? '');
  if (pathCmp !== 0) return pathCmp;
  return compareStringCodePoint(a.id ?? '', b.id ?? '');
}
