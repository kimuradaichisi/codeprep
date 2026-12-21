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
import { isExcludedPath, normalizePosixPath, normalizeRawInputs } from '../CandidateSnapshot';
import type { RawImpactJson, RawInspectJson, RawRelatedJson } from '../RawInputTypes';
import inspectSample from '../fixtures/inspect-sample.json';
import relatedSample from '../fixtures/related-sample.json';
import impactSample from '../fixtures/impact-sample.json';
import mismatchedSample from '../fixtures/mismatched-target.json';

describe('CandidateSnapshot', () => {
  it('normalizes POSIX paths correctly', () => {
    expect(normalizePosixPath('packages\\config\\src\\parse.ts')).toBe('packages/config/src/parse.ts');
    expect(normalizePosixPath('./packages/config/src/parse.ts')).toBe('packages/config/src/parse.ts');
  });

  it('filters out internal and excluded directories', () => {
    expect(isExcludedPath('.codeprep/cache.json')).toBe(true);
    expect(isExcludedPath('codeprep-output/result.json')).toBe(true);
    expect(isExcludedPath('node_modules/pkg/index.js')).toBe(true);
    expect(isExcludedPath('packages/foo/node_modules/bar/index.js')).toBe(true);
    expect(isExcludedPath('packages/config/src/parse.ts')).toBe(false);
  });

  it('aggregates candidates across inspect, related, and impact inputs', () => {
    const { snapshot, truncatedCandidatesCount } = normalizeRawInputs({
      taskId: 'test-task-1',
      task: 'Assess impact',
      repoRevision: 'rev-abc',
      codeprepVersion: '0.8.28',
      inspect: inspectSample as RawInspectJson,
      related: relatedSample as RawRelatedJson,
      impact: impactSample as RawImpactJson,
    });

    expect(snapshot.target.name).toBe('readConfig');
    expect(snapshot.target.path).toBe('packages/config/src/parse.ts');
    expect(truncatedCandidatesCount).toBe(0);

    // index.test.ts (in all 3), index.ts (inspect), cli/add/index.ts (related, impact), docs (impact)
    expect(snapshot.candidates.length).toBe(4);
    const testCand = snapshot.candidates.find((c) => c.path === 'packages/config/src/index.test.ts');
    expect(testCand).toBeDefined();
    expect(testCand?.sources).toContain('inspect');
    expect(testCand?.sources).toContain('related');
    expect(testCand?.sources).toContain('impact');
    expect(testCand?.evidenceIds.length).toBeGreaterThan(0);
  });

  it('generates stable deterministic IDs and ordering', () => {
    const run1 = normalizeRawInputs({
      taskId: 'task',
      task: 'task',
      repoRevision: 'rev',
      codeprepVersion: '0.8.28',
      inspect: inspectSample as RawInspectJson,
      related: relatedSample as RawRelatedJson,
      impact: impactSample as RawImpactJson,
    });
    const run2 = normalizeRawInputs({
      taskId: 'task',
      task: 'task',
      repoRevision: 'rev',
      codeprepVersion: '0.8.28',
      inspect: inspectSample as RawInspectJson,
      related: relatedSample as RawRelatedJson,
      impact: impactSample as RawImpactJson,
    });

    expect(run1.snapshot.candidates.map((c) => c.id)).toEqual(['C01', 'C02', 'C03', 'C04']);
    expect(run1.snapshot.candidates).toEqual(run2.snapshot.candidates);
  });

  it('rejects mismatched targets between raw inputs', () => {
    expect(() =>
      normalizeRawInputs({
        taskId: 'task',
        task: 'task',
        repoRevision: 'rev',
        codeprepVersion: '0.8.28',
        inspect: inspectSample as RawInspectJson,
        related: relatedSample as RawRelatedJson,
        impact: mismatchedSample as RawImpactJson,
      }),
    ).toThrowError(/INPUT_CONTRACT_ERROR: Target mismatch/);
  });

  it('enforces maximum candidate limit and records truncated count', () => {
    const manyCandidates = Array.from({ length: 25 }, (_, i) => ({
      path: `packages/pkg-${i}/index.ts`,
      score: 100 - i,
      relevanceScore: 100 - i,
      reasons: ['dependency'],
      evidence: [],
    }));

    const mockInspect: RawInspectJson = {
      ...inspectSample,
      result: {
        ...inspectSample.result,
        related: manyCandidates,
      },
    };

    const { snapshot, truncatedCandidatesCount } = normalizeRawInputs({
      taskId: 'task',
      task: 'task',
      repoRevision: 'rev',
      codeprepVersion: '0.8.28',
      inspect: mockInspect,
      related: { ...relatedSample, candidates: [] },
      impact: { ...impactSample, impactCandidates: [] },
    });

    expect(snapshot.candidates.length).toBe(20);
    expect(truncatedCandidatesCount).toBe(5);
  });
});
