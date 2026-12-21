/*
 * Copyright 2026 CodePrep Contributors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {
  CandidateRecord,
  CandidateSnapshot,
  CandidateSourceType,
  EvidenceRecord,
  TargetSnapshotInfo,
} from './types';
import type {
  RawCandidateDto,
  RawEvidenceDto,
  RawImpactJson,
  RawInspectJson,
  RawRelatedJson,
} from './RawInputTypes';

const MAX_CANDIDATES = 20;
const MAX_EVIDENCE_PER_CANDIDATE = 3;
const MAX_EXCERPT_CHARS = 300;

interface CandidateBuilder {
  readonly path: string;
  readonly symbol?: string;
  structuralScore?: number;
  readonly reasons: Set<string>;
  readonly sources: Set<CandidateSourceType>;
  readonly rawEvidences: RawEvidenceDto[];
}

export function normalizePosixPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function isExcludedPath(p: string): boolean {
  const norm = normalizePosixPath(p);
  return (
    norm.startsWith('.codeprep/') ||
    norm.startsWith('codeprep-output/') ||
    norm.startsWith('node_modules/') ||
    norm.includes('/node_modules/')
  );
}

function resolveTarget(
  inspect: RawInspectJson,
  related: RawRelatedJson,
  impact: RawImpactJson,
): TargetSnapshotInfo {
  const t = inspect.result?.target ?? related.target ?? impact.target;
  if (!t || !t.name || !t.path) {
    throw new Error('INPUT_CONTRACT_ERROR: Target information is missing');
  }
  const typeStr = t.targetType === 'file' ? 'file' : 'symbol';
  return {
    name: t.name,
    type: typeStr,
    path: normalizePosixPath(t.path),
  };
}

function validateConsistency(
  inspect: RawInspectJson,
  related: RawRelatedJson,
  impact: RawImpactJson,
): void {
  const targets = [inspect.result?.target, related.target, impact.target].filter(Boolean);
  if (targets.length === 0) {
    throw new Error('INPUT_CONTRACT_ERROR: No target found in any raw JSON');
  }
  const firstName = targets[0]?.name;
  const firstPath = targets[0]?.path ? normalizePosixPath(targets[0].path) : undefined;
  for (const t of targets) {
    if (t?.name !== firstName || (t?.path && normalizePosixPath(t.path) !== firstPath)) {
      throw new Error(`INPUT_CONTRACT_ERROR: Target mismatch between inputs (${firstName} vs ${t?.name})`);
    }
  }
}

function registerCandidate(
  map: Map<string, CandidateBuilder>,
  raw: RawCandidateDto,
  source: CandidateSourceType,
): void {
  const rawPath = raw.path ?? raw.relativePath;
  if (!rawPath || isExcludedPath(rawPath)) {
    return;
  }
  const normPath = normalizePosixPath(rawPath);
  const symbol = raw.target?.name;
  const key = symbol ? `${normPath}::${symbol}` : normPath;
  let entry = map.get(key);
  if (!entry) {
    entry = {
      path: normPath,
      symbol,
      reasons: new Set(),
      sources: new Set(),
      rawEvidences: [],
    };
    map.set(key, entry);
  }
  entry.sources.add(source);
  const score = raw.score ?? raw.relevanceScore;
  if (score !== undefined && (entry.structuralScore === undefined || score > entry.structuralScore)) {
    entry.structuralScore = score;
  }
  for (const r of raw.reasons ?? []) {
    entry.reasons.add(r);
  }
  for (const ev of raw.evidence ?? []) {
    entry.rawEvidences.push(ev);
  }
}

function buildEvidence(
  candId: string,
  rawList: readonly RawEvidenceDto[],
  evCounter: { count: number },
): readonly EvidenceRecord[] {
  const results: EvidenceRecord[] = [];
  const limited = rawList.slice(0, MAX_EVIDENCE_PER_CANDIDATE);
  for (const ev of limited) {
    evCounter.count += 1;
    const evId = `E${String(evCounter.count).padStart(2, '0')}`;
    const excerpt = ev.detail ? ev.detail.slice(0, MAX_EXCERPT_CHARS) : undefined;
    results.push({
      id: evId,
      candidateId: candId,
      path: normalizePosixPath(ev.path ?? ''),
      line: ev.startLine,
      kind: ev.kind ?? 'unknown',
      excerpt,
    });
  }
  return results;
}

export interface NormalizeResult {
  readonly snapshot: CandidateSnapshot;
  readonly truncatedCandidatesCount: number;
}

export function normalizeRawInputs(params: {
  readonly taskId: string;
  readonly task: string;
  readonly repoRevision: string;
  readonly codeprepVersion: string;
  readonly inspect: RawInspectJson;
  readonly related: RawRelatedJson;
  readonly impact: RawImpactJson;
}): NormalizeResult {
  validateConsistency(params.inspect, params.related, params.impact);
  const target = resolveTarget(params.inspect, params.related, params.impact);
  const candMap = new Map<string, CandidateBuilder>();

  for (const c of params.inspect.result?.related ?? []) {
    registerCandidate(candMap, c, 'inspect');
  }
  for (const c of params.related.candidates ?? []) {
    registerCandidate(candMap, c, 'related');
  }
  for (const c of params.impact.impactCandidates ?? []) {
    registerCandidate(candMap, c, 'impact');
  }

  const allBuilders = Array.from(candMap.values()).sort(
    (a, b) => (b.structuralScore ?? 0) - (a.structuralScore ?? 0) || a.path.localeCompare(b.path),
  );

  const selected = allBuilders.slice(0, MAX_CANDIDATES);
  const truncatedCount = Math.max(0, allBuilders.length - MAX_CANDIDATES);

  const candidates: CandidateRecord[] = [];
  const allEvidence: EvidenceRecord[] = [];
  const evCounter = { count: 0 };

  selected.forEach((builder, idx) => {
    const candId = `C${String(idx + 1).padStart(2, '0')}`;
    const evList = buildEvidence(candId, builder.rawEvidences, evCounter);
    for (const e of evList) {
      allEvidence.push(e);
    }
    candidates.push({
      id: candId,
      path: builder.path,
      symbol: builder.symbol,
      structuralScore: builder.structuralScore,
      reasons: Array.from(builder.reasons),
      evidenceIds: evList.map((e) => e.id),
      sources: Array.from(builder.sources),
    });
  });

  return {
    snapshot: {
      schemaVersion: 1,
      taskId: params.taskId,
      task: params.task,
      repoRevision: params.repoRevision,
      codeprepVersion: params.codeprepVersion,
      target,
      candidates,
      evidence: allEvidence,
    },
    truncatedCandidatesCount: truncatedCount,
  };
}
