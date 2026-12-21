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

import type { CandidateSnapshot, RankedCandidate, RankingOutput } from './types';

export interface ValidationSuccess {
  readonly ok: true;
  readonly output: RankingOutput;
}

export interface ValidationFailure {
  readonly ok: false;
  readonly reason: string;
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

function validateCandidateIds(
  ranked: readonly RankedCandidate[],
  snapshot: CandidateSnapshot,
): string | undefined {
  const expectedIds = new Set(snapshot.candidates.map((c) => c.id));
  const seenIds = new Set<string>();

  for (const item of ranked) {
    if (!expectedIds.has(item.candidateId)) {
      return `Unknown candidateId found: ${item.candidateId}`;
    }
    if (seenIds.has(item.candidateId)) {
      return `Duplicate candidateId found: ${item.candidateId}`;
    }
    seenIds.add(item.candidateId);
  }

  for (const expected of expectedIds) {
    if (!seenIds.has(expected)) {
      return `Missing candidateId in ranking: ${expected}`;
    }
  }
  return undefined;
}

function validateEvidenceIds(
  ranked: readonly RankedCandidate[],
  snapshot: CandidateSnapshot,
): string | undefined {
  const candMap = new Map(snapshot.candidates.map((c) => [c.id, new Set(c.evidenceIds)]));

  for (const item of ranked) {
    const validEvIds = candMap.get(item.candidateId);
    for (const evId of item.evidenceIds) {
      if (!validEvIds || !validEvIds.has(evId)) {
        return `Invalid or unassigned evidenceId "${evId}" for candidate "${item.candidateId}"`;
      }
    }
  }
  return undefined;
}

function validateBasicStructure(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null) {
    return 'Output is not an object';
  }
  const obj = data as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return 'schemaVersion must be 1';
  }
  if (!Array.isArray(obj.ranked)) {
    return 'ranked must be an array';
  }
  if (!Array.isArray(obj.unresolvedQuestions)) {
    return 'unresolvedQuestions must be an array';
  }
  return undefined;
}

function validateItemFields(item: unknown): string | undefined {
  if (typeof item !== 'object' || item === null) {
    return 'ranked item is not an object';
  }
  const rec = item as Record<string, unknown>;
  if (typeof rec.candidateId !== 'string') {
    return 'candidateId must be string';
  }
  if (!['HIGH', 'MEDIUM', 'LOW'].includes(String(rec.priority))) {
    return `invalid priority: ${String(rec.priority)}`;
  }
  if (typeof rec.reason !== 'string') {
    return 'reason must be string';
  }
  if (!Array.isArray(rec.evidenceIds)) {
    return 'evidenceIds must be an array';
  }
  if (typeof rec.needsInspection !== 'boolean') {
    return 'needsInspection must be boolean';
  }
  return undefined;
}

export function validateRankingOutput(
  rawJsonString: string,
  snapshot: CandidateSnapshot,
): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonString);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `JSON syntax error: ${msg}` };
  }

  const basicErr = validateBasicStructure(parsed);
  if (basicErr) {
    return { ok: false, reason: basicErr };
  }

  const obj = parsed as { ranked: unknown[]; unresolvedQuestions: unknown[] };
  const rankedItems: RankedCandidate[] = [];

  for (const it of obj.ranked) {
    const itemErr = validateItemFields(it);
    if (itemErr) {
      return { ok: false, reason: itemErr };
    }
    const rec = it as Record<string, unknown>;
    rankedItems.push({
      candidateId: String(rec.candidateId),
      priority: rec.priority as 'HIGH' | 'MEDIUM' | 'LOW',
      reason: String(rec.reason),
      evidenceIds: (rec.evidenceIds as unknown[]).map(String),
      needsInspection: Boolean(rec.needsInspection),
    });
  }

  const idErr = validateCandidateIds(rankedItems, snapshot);
  if (idErr) {
    return { ok: false, reason: idErr };
  }

  const evErr = validateEvidenceIds(rankedItems, snapshot);
  if (evErr) {
    return { ok: false, reason: evErr };
  }

  return {
    ok: true,
    output: {
      schemaVersion: 1,
      ranked: rankedItems,
      unresolvedQuestions: obj.unresolvedQuestions.map(String),
    },
  };
}
