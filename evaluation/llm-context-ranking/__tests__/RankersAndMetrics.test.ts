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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeterministicRanker } from '../DeterministicRanker';
import { evaluateRanking } from '../EvaluationMetrics';
import { GeminiRanker } from '../GeminiRanker';
import { OllamaRanker } from '../OllamaRanker';
import type { CandidateSnapshot, GoldEvaluationSet, RankConfig } from '../types';

const testSnapshot: CandidateSnapshot = {
  schemaVersion: 1,
  taskId: 'task-metrics',
  task: 'Impact assessment',
  repoRevision: 'rev-0',
  codeprepVersion: '0.8.28',
  target: { name: 'readConfig', type: 'symbol', path: 'packages/config/src/parse.ts' },
  candidates: [
    {
      id: 'C01',
      path: 'packages/config/src/index.test.ts',
      structuralScore: 90,
      reasons: ['tests'],
      evidenceIds: ['E01'],
      sources: ['inspect'],
    },
    {
      id: 'C02',
      path: 'packages/cli/src/commands/add/index.ts',
      structuralScore: 80,
      reasons: ['imports'],
      evidenceIds: ['E02'],
      sources: ['related'],
    },
    {
      id: 'C03',
      path: 'docs/guide.md',
      structuralScore: 20,
      reasons: ['doc'],
      evidenceIds: [],
      sources: ['impact'],
    },
  ],
  evidence: [
    { id: 'E01', candidateId: 'C01', path: 'packages/config/src/index.test.ts', kind: 'test' },
    { id: 'E02', candidateId: 'C02', path: 'packages/cli/src/commands/add/index.ts', kind: 'import' },
  ],
};

const goldSet: GoldEvaluationSet = {
  taskId: 'task-metrics',
  target: 'readConfig',
  relevantPaths: ['packages/config/src/index.test.ts', 'packages/cli/src/commands/add/index.ts'],
};

describe('Rankers and EvaluationMetrics', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.GEMINI_API_KEY;
    vi.restoreAllMocks();
  });

  it('DeterministicRanker maintains baseline order and scores', async () => {
    const ranker = new DeterministicRanker();
    const res = await ranker.rank(testSnapshot, {
      provider: 'deterministic',
      model: 'baseline',
      timeoutMs: 1000,
      temperature: 0,
      maxOutputTokens: 100,
    });

    expect(res.status).toBe('SUCCESS');
    expect(res.output?.ranked.map((r) => r.candidateId)).toEqual(['C01', 'C02', 'C03']);
    expect(res.output?.ranked[0].priority).toBe('HIGH');
    expect(res.output?.ranked[2].priority).toBe('LOW');

    const evalReport = evaluateRanking(res, testSnapshot, goldSet);
    expect(evalReport.quality.candidatePoolCoverage).toBe(1.0);
    expect(evalReport.quality.precisionAt1).toBe(1.0);
    expect(evalReport.quality.mrr).toBe(1.0);
  });

  it('OllamaRanker handles mock response and records token metrics', async () => {
    const mockJsonContent = JSON.stringify({
      schemaVersion: 1,
      ranked: [
        { candidateId: 'C01', priority: 'HIGH', reason: 'Direct test', evidenceIds: ['E01'], needsInspection: true },
        { candidateId: 'C02', priority: 'HIGH', reason: 'Consumer', evidenceIds: ['E02'], needsInspection: true },
        { candidateId: 'C03', priority: 'LOW', reason: 'Doc', evidenceIds: [], needsInspection: false },
      ],
      unresolvedQuestions: [],
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        message: { content: mockJsonContent },
        prompt_eval_count: 350,
        eval_count: 120,
        total_duration: 1500000000,
      }),
    });

    const ranker = new OllamaRanker();
    const config: RankConfig = {
      provider: 'ollama',
      model: 'ornith-1.5-agent:9b',
      timeoutMs: 5000,
      temperature: 0,
      maxOutputTokens: 2048,
    };

    const res = await ranker.rank(testSnapshot, config);
    expect(res.status).toBe('SUCCESS');
    expect(res.usage?.promptTokens).toBe(350);
    expect(res.usage?.completionTokens).toBe(120);
    expect(res.usage?.totalTokens).toBe(470);
  });

  it('OllamaRanker classifies connection failure after retry as FAILED', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    const ranker = new OllamaRanker();
    const res = await ranker.rank(testSnapshot, {
      provider: 'ollama',
      model: 'ornith-1.5-agent:9b',
      timeoutMs: 1000,
      temperature: 0,
      maxOutputTokens: 2048,
    });

    expect(res.status).toBe('FAILED');
    expect(res.errorMessage).toMatch(/ECONNREFUSED/);
    expect(res.retryCount).toBe(1);
  });

  it('GeminiRanker is SKIPPED when allowPaid is false or API key is missing', async () => {
    const ranker = new GeminiRanker();
    const resNoPaid = await ranker.rank(testSnapshot, {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      timeoutMs: 1000,
      temperature: 0,
      maxOutputTokens: 100,
      allowPaid: false,
    });
    expect(resNoPaid.status).toBe('SKIPPED');

    const resNoKey = await ranker.rank(testSnapshot, {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      timeoutMs: 1000,
      temperature: 0,
      maxOutputTokens: 100,
      allowPaid: true,
    });
    expect(resNoKey.status).toBe('SKIPPED');
    expect(resNoKey.errorMessage).toMatch(/GEMINI_API_KEY/);
  });

  it('GeminiRanker computes estimated USD cost when successful', async () => {
    process.env.GEMINI_API_KEY = 'mock-key';
    const mockOutput = JSON.stringify({
      schemaVersion: 1,
      ranked: [
        { candidateId: 'C02', priority: 'HIGH', reason: 'Consumer', evidenceIds: ['E02'], needsInspection: true },
        { candidateId: 'C01', priority: 'HIGH', reason: 'Test', evidenceIds: ['E01'], needsInspection: true },
        { candidateId: 'C03', priority: 'LOW', reason: 'Doc', evidenceIds: [], needsInspection: false },
      ],
      unresolvedQuestions: [],
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: mockOutput }] } }],
        usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, totalTokenCount: 1200 },
      }),
    });

    const ranker = new GeminiRanker();
    const res = await ranker.rank(testSnapshot, {
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      timeoutMs: 5000,
      temperature: 0,
      maxOutputTokens: 2048,
      allowPaid: true,
    });

    expect(res.status).toBe('SUCCESS');
    expect(res.usage?.totalTokens).toBe(1200);
    // (1000 * 0.15 + 200 * 0.6) / 1M = (150 + 120) / 1M = 0.00027
    expect(res.usage?.estimatedUsdCost).toBeCloseTo(0.00027, 5);
  });

  it('EvaluationMetrics does not fabricate gold metrics when gold set is omitted', async () => {
    const ranker = new DeterministicRanker();
    const res = await ranker.rank(testSnapshot, {
      provider: 'deterministic',
      model: 'baseline',
      timeoutMs: 1000,
      temperature: 0,
      maxOutputTokens: 100,
    });

    const evalReport = evaluateRanking(res, testSnapshot);
    expect(evalReport.quality.candidatePoolCoverage).toBeUndefined();
    expect(evalReport.quality.precisionAt5).toBeUndefined();
    expect(evalReport.quality.mrr).toBeUndefined();
    expect(evalReport.quality.jsonValidRate).toBe(1.0);
    expect(evalReport.quality.unknownCandidateRate).toBe(0.0);
  });
});
