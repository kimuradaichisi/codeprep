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

/**
 * 候補の出所ソース
 */
export type CandidateSourceType = 'inspect' | 'related' | 'impact';

/**
 * 候補の優先度
 */
export type CandidatePriority = 'HIGH' | 'MEDIUM' | 'LOW';

/**
 * 安定IDが付与された候補レコード
 */
export interface CandidateRecord {
  readonly id: string;
  readonly path: string;
  readonly symbol?: string;
  readonly structuralScore?: number;
  readonly reasons: readonly string[];
  readonly evidenceIds: readonly string[];
  readonly sources: readonly CandidateSourceType[];
}

/**
 * 根拠レコード
 */
export interface EvidenceRecord {
  readonly id: string;
  readonly candidateId: string;
  readonly path: string;
  readonly line?: number;
  readonly kind: string;
  readonly excerpt?: string;
}

/**
 * 対象ターゲット情報
 */
export interface TargetSnapshotInfo {
  readonly name: string;
  readonly type: 'file' | 'symbol';
  readonly path: string;
}

/**
 * 実験用正規化スナップショット
 */
export interface CandidateSnapshot {
  readonly schemaVersion: 1;
  readonly taskId: string;
  readonly task: string;
  readonly repoRevision: string;
  readonly codeprepVersion: string;
  readonly target: TargetSnapshotInfo;
  readonly candidates: readonly CandidateRecord[];
  readonly evidence: readonly EvidenceRecord[];
}

/**
 * 再順位付けされた単一候補
 */
export interface RankedCandidate {
  readonly candidateId: string;
  readonly priority: CandidatePriority;
  readonly reason: string;
  readonly evidenceIds: readonly string[];
  readonly needsInspection: boolean;
}

/**
 * ランキング出力契約
 */
export interface RankingOutput {
  readonly schemaVersion: 1;
  readonly ranked: readonly RankedCandidate[];
  readonly unresolvedQuestions: readonly string[];
}

/**
 * プロバイダー識別子
 */
export type ProviderId = 'deterministic' | 'ollama' | 'gemini';

/**
 * ランキング実行設定
 */
export interface RankConfig {
  readonly provider: ProviderId;
  readonly model: string;
  readonly timeoutMs: number;
  readonly temperature: number;
  readonly maxOutputTokens: number;
  readonly endpointUrl?: string;
  readonly allowPaid?: boolean;
}

/**
 * トークン・コスト使用量
 */
export interface UsageRecord {
  readonly promptTokens?: number;
  readonly completionTokens?: number;
  readonly totalTokens?: number;
  readonly estimatedUsdCost?: number;
}

/**
 * ランキング実行結果ステータス
 */
export type RankStatus = 'SUCCESS' | 'INVALID_OUTPUT' | 'FAILED' | 'SKIPPED';

/**
 * ランキング実行結果
 */
export interface RankResult {
  readonly provider: ProviderId;
  readonly model: string;
  readonly status: RankStatus;
  readonly promptVersion: string;
  readonly output?: RankingOutput;
  readonly errorMessage?: string;
  readonly wallClockMs: number;
  readonly modelInvocationMs?: number;
  readonly usage?: UsageRecord;
  readonly retryCount: number;
}

/**
 * Gold 評価セット
 */
export interface GoldEvaluationSet {
  readonly taskId: string;
  readonly target: string;
  readonly relevantPaths: readonly string[];
  readonly highlyRelevantPaths?: readonly string[];
}
