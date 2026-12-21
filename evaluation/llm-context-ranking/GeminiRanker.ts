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

import type { CandidateRanker } from './CandidateRanker';
import {
  buildSystemPrompt,
  buildUserPrompt,
  PROMPT_VERSION,
  RANKING_JSON_SCHEMA,
} from './PromptBuilder';
import { validateRankingOutput } from './RankingValidator';
import type { CandidateSnapshot, RankConfig, RankResult, UsageRecord } from './types';

interface GeminiUsageMetadata {
  readonly promptTokenCount?: number;
  readonly candidatesTokenCount?: number;
  readonly totalTokenCount?: number;
}

interface GeminiPart {
  readonly text?: string;
}

interface GeminiCandidate {
  readonly content?: { readonly parts?: readonly GeminiPart[] };
  readonly finishReason?: string;
}

interface GeminiGenerateResponse {
  readonly candidates?: readonly GeminiCandidate[];
  readonly usageMetadata?: GeminiUsageMetadata;
  readonly error?: { readonly code?: number; readonly message?: string; readonly status?: string };
}

function calculateEstimatedCost(model: string, inputTokens?: number, outputTokens?: number): number | undefined {
  if (inputTokens === undefined && outputTokens === undefined) return undefined;
  const inTok = inputTokens ?? 0;
  const outTok = outputTokens ?? 0;
  // Gemini 2.5 Flash pricing: $0.15/1M input, $0.60/1M output
  if (model.includes('gemini-2.5-flash') || model.includes('gemini-1.5-flash')) {
    return (inTok * 0.15 + outTok * 0.6) / 1_000_000;
  }
  // Default fallback estimate ($0.20/1M in, $0.80/1M out)
  return (inTok * 0.2 + outTok * 0.8) / 1_000_000;
}

export class GeminiRanker implements CandidateRanker {
  private getApiKey(): string | undefined {
    return process.env.GEMINI_API_KEY;
  }

  private buildRequestBody(input: CandidateSnapshot, config: RankConfig): string {
    return JSON.stringify({
      systemInstruction: {
        parts: [{ text: buildSystemPrompt() }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: buildUserPrompt(input) }],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: RANKING_JSON_SCHEMA,
        temperature: config.temperature,
        maxOutputTokens: config.maxOutputTokens,
      },
    });
  }

  private parseUsage(model: string, meta?: GeminiUsageMetadata): UsageRecord | undefined {
    if (!meta) return undefined;
    return {
      promptTokens: meta.promptTokenCount,
      completionTokens: meta.candidatesTokenCount,
      totalTokens: meta.totalTokenCount,
      estimatedUsdCost: calculateEstimatedCost(model, meta.promptTokenCount, meta.candidatesTokenCount),
    };
  }

  private async callGeminiApi(
    url: string,
    apiKey: string,
    body: string,
    timeoutMs: number,
  ): Promise<{ data: GeminiGenerateResponse; durationMs: number }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = Date.now();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body,
        signal: controller.signal,
      });
      const data = (await res.json()) as GeminiGenerateResponse;
      if (!res.ok || data.error) {
        const errMsg = data.error?.message ?? `HTTP ${res.status}: ${res.statusText}`;
        throw new Error(errMsg);
      }
      return { data, durationMs: Date.now() - start };
    } finally {
      clearTimeout(timer);
    }
  }

  public async rank(input: CandidateSnapshot, config: RankConfig): Promise<RankResult> {
    const start = Date.now();
    if (!config.allowPaid) {
      return {
        provider: 'gemini',
        model: config.model,
        status: 'SKIPPED',
        promptVersion: PROMPT_VERSION,
        errorMessage: 'Paid API call not allowed. Pass --allow-paid to enable Gemini.',
        wallClockMs: 0,
        retryCount: 0,
      };
    }

    const apiKey = this.getApiKey();
    if (!apiKey) {
      return {
        provider: 'gemini',
        model: config.model,
        status: 'SKIPPED',
        promptVersion: PROMPT_VERSION,
        errorMessage: 'GEMINI_API_KEY environment variable is not set.',
        wallClockMs: 0,
        retryCount: 0,
      };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`;
    const body = this.buildRequestBody(input, config);

    try {
      const { data, durationMs } = await this.callGeminiApi(url, apiKey, body, config.timeoutMs);
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const usage = this.parseUsage(config.model, data.usageMetadata);

      const validation = validateRankingOutput(text, input);
      if (!validation.ok) {
        return {
          provider: 'gemini',
          model: config.model,
          status: 'INVALID_OUTPUT',
          promptVersion: PROMPT_VERSION,
          errorMessage: validation.reason,
          wallClockMs: Date.now() - start,
          modelInvocationMs: durationMs,
          usage,
          retryCount: 0,
        };
      }

      return {
        provider: 'gemini',
        model: config.model,
        status: 'SUCCESS',
        promptVersion: PROMPT_VERSION,
        output: validation.output,
        wallClockMs: Date.now() - start,
        modelInvocationMs: durationMs,
        usage,
        retryCount: 0,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        provider: 'gemini',
        model: config.model,
        status: 'FAILED',
        promptVersion: PROMPT_VERSION,
        errorMessage: `Gemini API invocation error: ${msg}`,
        wallClockMs: Date.now() - start,
        retryCount: 0,
      };
    }
  }
}
