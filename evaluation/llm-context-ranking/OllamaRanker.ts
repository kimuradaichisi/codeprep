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

interface OllamaChatResponse {
  readonly message?: { readonly content?: string };
  readonly prompt_eval_count?: number;
  readonly eval_count?: number;
  readonly total_duration?: number;
}

export class OllamaRanker implements CandidateRanker {
  private readonly defaultEndpoint = 'http://127.0.0.1:11434/api/chat';

  private buildPayload(input: CandidateSnapshot, config: RankConfig): string {
    return JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: buildUserPrompt(input) },
      ],
      stream: false,
      format: RANKING_JSON_SCHEMA,
      options: {
        temperature: config.temperature,
      },
    });
  }

  private parseUsage(data: OllamaChatResponse): UsageRecord {
    const prompt = data.prompt_eval_count;
    const completion = data.eval_count;
    const total = prompt !== undefined && completion !== undefined ? prompt + completion : undefined;
    return {
      promptTokens: prompt,
      completionTokens: completion,
      totalTokens: total,
    };
  }

  private async executeFetch(
    url: string,
    payload: string,
    timeoutMs: number,
  ): Promise<{ text: string; data: OllamaChatResponse; durationMs: number }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = Date.now();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Ollama HTTP error ${res.status}: ${res.statusText}`);
      }
      const data = (await res.json()) as OllamaChatResponse;
      const content = data.message?.content ?? '';
      return { text: content, data, durationMs: Date.now() - start };
    } finally {
      clearTimeout(timer);
    }
  }

  public async rank(input: CandidateSnapshot, config: RankConfig): Promise<RankResult> {
    const start = Date.now();
    const endpoint = config.endpointUrl ?? this.defaultEndpoint;
    const payload = this.buildPayload(input, config);
    let retryCount = 0;

    let resData: { text: string; data: OllamaChatResponse; durationMs: number };
    try {
      resData = await this.executeFetch(endpoint, payload, config.timeoutMs);
    } catch (err: unknown) {
      retryCount += 1;
      try {
        resData = await this.executeFetch(endpoint, payload, config.timeoutMs);
      } catch (retryErr: unknown) {
        const msg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        return {
          provider: 'ollama',
          model: config.model,
          status: 'FAILED',
          promptVersion: PROMPT_VERSION,
          errorMessage: `Ollama invocation failed after retry: ${msg}`,
          wallClockMs: Date.now() - start,
          retryCount,
        };
      }
    }

    const validation = validateRankingOutput(resData.text, input);
    if (!validation.ok) {
      return {
        provider: 'ollama',
        model: config.model,
        status: 'INVALID_OUTPUT',
        promptVersion: PROMPT_VERSION,
        errorMessage: validation.reason,
        wallClockMs: Date.now() - start,
        modelInvocationMs: resData.durationMs,
        usage: this.parseUsage(resData.data),
        retryCount,
      };
    }

    return {
      provider: 'ollama',
      model: config.model,
      status: 'SUCCESS',
      promptVersion: PROMPT_VERSION,
      output: validation.output,
      wallClockMs: Date.now() - start,
      modelInvocationMs: resData.durationMs,
      usage: this.parseUsage(resData.data),
      retryCount,
    };
  }
}
