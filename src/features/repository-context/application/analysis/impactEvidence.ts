/*
 * Copyright 2026 CodePrep Contributors
 */
import type { CanonicalEvidenceDto } from '../contract/CanonicalResultModel';

export function buildImpactEvidence(kind: string, path: string, targetPath: string, detail: string): CanonicalEvidenceDto {
  return {
    id: `impact:${kind}:${path}->${targetPath}`,
    kind,
    path,
    relatedPath: targetPath,
    detail,
  };
}
