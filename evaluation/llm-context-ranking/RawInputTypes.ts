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
 * Raw JSON 内の Target 表現
 */
export interface RawTargetDto {
  readonly targetType?: string;
  readonly name?: string;
  readonly path?: string;
}

/**
 * Raw JSON 内の Evidence 表現
 */
export interface RawEvidenceDto {
  readonly id?: string;
  readonly kind?: string;
  readonly path?: string;
  readonly startLine?: number;
  readonly detail?: string;
}

/**
 * Raw JSON 内の Candidate 表現
 */
export interface RawCandidateDto {
  readonly path?: string;
  readonly relativePath?: string;
  readonly score?: number;
  readonly relevanceScore?: number;
  readonly reasons?: readonly string[];
  readonly evidence?: readonly RawEvidenceDto[];
  readonly target?: RawTargetDto;
}

/**
 * Raw Inspect 出力
 */
export interface RawInspectJson {
  readonly schemaVersion?: number;
  readonly ok?: boolean;
  readonly repository?: { readonly id?: string; readonly root?: string };
  readonly result?: {
    readonly target?: RawTargetDto;
    readonly related?: readonly RawCandidateDto[];
    readonly evidence?: readonly RawEvidenceDto[];
  };
}

/**
 * Raw Related 出力
 */
export interface RawRelatedJson {
  readonly schemaVersion?: number;
  readonly ok?: boolean;
  readonly repository?: { readonly id?: string; readonly root?: string };
  readonly target?: RawTargetDto;
  readonly candidates?: readonly RawCandidateDto[];
}

/**
 * Raw Impact 出力
 */
export interface RawImpactJson {
  readonly schemaVersion?: number;
  readonly ok?: boolean;
  readonly repository?: { readonly id?: string; readonly root?: string };
  readonly target?: RawTargetDto;
  readonly impactCandidates?: readonly RawCandidateDto[];
}
