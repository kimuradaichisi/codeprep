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

import { describe, expect, it } from 'vitest';
import { validateRankingOutput } from '../RankingValidator';
import type { CandidateSnapshot } from '../types';

const mockSnapshot: CandidateSnapshot = {
  schemaVersion: 1,
  taskId: 'task-1',
  task: 'test',
  repoRevision: 'rev-1',
  codeprepVersion: '0.8.28',
  target: { name: 'fn', type: 'symbol', path: 'src/fn.ts' },
  candidates: [
    {
      id: 'C01',
      path: 'src/a.ts',
      reasons: ['test'],
      evidenceIds: ['E01'],
      sources: ['inspect'],
    },
    {
      id: 'C02',
      path: 'src/b.ts',
      reasons: ['doc'],
      evidenceIds: ['E02'],
      sources: ['impact'],
    },
  ],
  evidence: [
    { id: 'E01', candidateId: 'C01', path: 'src/a.ts', kind: 'test' },
    { id: 'E02', candidateId: 'C02', path: 'src/b.ts', kind: 'doc' },
  ],
};

describe('RankingValidator', () => {
  it('validates correct ranking output matching candidate snapshot', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      ranked: [
        {
          candidateId: 'C01',
          priority: 'HIGH',
          reason: 'Exercised in test',
          evidenceIds: ['E01'],
          needsInspection: true,
        },
        {
          candidateId: 'C02',
          priority: 'LOW',
          reason: 'Weak doc mention',
          evidenceIds: ['E02'],
          needsInspection: false,
        },
      ],
      unresolvedQuestions: [],
    });

    const res = validateRankingOutput(raw, mockSnapshot);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.output.ranked.length).toBe(2);
      expect(res.output.ranked[0].candidateId).toBe('C01');
    }
  });

  it('rejects malformed JSON syntax', () => {
    const res = validateRankingOutput('{ invalid json', mockSnapshot);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toMatch(/JSON syntax error/);
    }
  });

  it('rejects output with duplicate candidate IDs', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      ranked: [
        {
          candidateId: 'C01',
          priority: 'HIGH',
          reason: 'r1',
          evidenceIds: [],
          needsInspection: true,
        },
        {
          candidateId: 'C01',
          priority: 'LOW',
          reason: 'r2',
          evidenceIds: [],
          needsInspection: false,
        },
      ],
      unresolvedQuestions: [],
    });
    const res = validateRankingOutput(raw, mockSnapshot);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toMatch(/Duplicate candidateId/);
    }
  });

  it('rejects output with missing candidate IDs', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      ranked: [
        {
          candidateId: 'C01',
          priority: 'HIGH',
          reason: 'r1',
          evidenceIds: [],
          needsInspection: true,
        },
      ],
      unresolvedQuestions: [],
    });
    const res = validateRankingOutput(raw, mockSnapshot);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toMatch(/Missing candidateId.*C02/);
    }
  });

  it('rejects output with unknown candidate IDs', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      ranked: [
        {
          candidateId: 'C01',
          priority: 'HIGH',
          reason: 'r1',
          evidenceIds: [],
          needsInspection: true,
        },
        {
          candidateId: 'C99',
          priority: 'LOW',
          reason: 'r2',
          evidenceIds: [],
          needsInspection: false,
        },
      ],
      unresolvedQuestions: [],
    });
    const res = validateRankingOutput(raw, mockSnapshot);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toMatch(/Unknown candidateId/);
    }
  });

  it('rejects misassigned or fabricated evidence IDs', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      ranked: [
        {
          candidateId: 'C01',
          priority: 'HIGH',
          reason: 'r1',
          evidenceIds: ['E02'], // E02 belongs to C02, not C01!
          needsInspection: true,
        },
        {
          candidateId: 'C02',
          priority: 'LOW',
          reason: 'r2',
          evidenceIds: [],
          needsInspection: false,
        },
      ],
      unresolvedQuestions: [],
    });
    const res = validateRankingOutput(raw, mockSnapshot);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toMatch(/Invalid or unassigned evidenceId/);
    }
  });
});
