# Structured Result Contract (Canonical Architecture Specification)

## 1. 概要 (Overview)

CodePrep は **Repository Analysis API** として、CLI および MCP (Model Context Protocol) から返却されるすべての出力を、AI Agent や開発者ツールが長期的に依存できる **Versioned Structured Result Contract** として正式に固定します。

```
Input (Task / Goal / Options)
        ↓
Application UseCase
        ↓
Canonical Result Model (Domain/Application)
   ┌──────────────┐
   ↓              ↓
 CLI Adapter    MCP Adapter
 (stdout: JSON) (Tool Response: JSON)
```

---

## 2. Canonical Public Envelope

CLI および MCP は以下の標準エンベロープ構造に準拠します。

```json
{
  "schemaVersion": 1,
  "ok": true,
  "task": "Fix payment retry policy",
  "workspace": "D:/git/codeprep",
  "result": {
    "decision": "AUTO_FAST_PACK",
    "confidence": { "level": "HIGH", "score": 90 },
    "requiresSelection": false,
    "strategy": "standard",
    "candidates": [ ... ],
    "contextPack": { ... }
  },
  "warnings": []
}
```

- **`schemaVersion`**: 必須（整数値 `1`）。外部コンシューマがスキーマバージョンを明示的に検証可能。
- **`ok`**: ブール値。コマンド・ツール実行の成否。
- **`workspace` / `path`**: 必ず **POSIX 相対パス**（または正規化されたワークスペース識別子）。Windows パス（`\`）や絶対ローカルパスの公開出力を排除。

---

## 3. Core Models

### 3.1 Candidate / Node DTO
```typescript
interface CanonicalCandidateDto {
  readonly id?: string;               // 一意識別子 (POSIX relative path)
  readonly path: string;              // POSIX relative path
  readonly relativePath: string;      // 後方互換用エイリアス (= path)
  readonly score: number;             // 後方互換スコア
  readonly discoveryScore?: number;   // MCP 後方互換スコアエイリアス
  readonly relevanceScore: number;    // 0..100 に正規化された説明可能な関連度スコア
  readonly rank?: number;             // 1-indexed ソート順位
  readonly role?: string;             // アーティファクト役割 ('IMPLEMENTATION' | 'TEST' | 'DOC' | 'CONFIG' | 'OTHER')
  readonly source?: string;           // 抽出元 ('deterministic' | 'semantic' | 'manual')
  readonly supportScore?: number;     // エビデンス支持度スコア
  readonly reasons: readonly string[];// kebab-case 正規化シグナル名
  readonly matchedTerms?: readonly string[];
  readonly evidence?: readonly CanonicalEvidenceDto[];
}
```

### 3.2 Evidence DTO
```typescript
interface CanonicalEvidenceDto {
  readonly id?: string;          // 一意識別子 (kind:path:relatedPath)
  readonly kind: string;        // 'dependency' | 'relatedTest' | 'gitCoChange' | 'directoryProximity' | 'markdownLink' | 'symbolSupport'
  readonly path?: string;       // 候補ファイルの POSIX パス
  readonly relatedPath?: string;// 関連ファイルの POSIX 相対パス
  readonly relatedSymbol?: string;
  readonly score?: number;
  readonly detail?: string;
  readonly startLine?: number;
  readonly endLine?: number;
}
```

---

## 4. Relevance vs Confidence (関連性と確信度の分離)

- **Relevance (`relevanceScore`)**:
  - **意味**: 今回のタスクに「どれだけ関係しているか」。
  - **用途**: ランキング、上位候補の選別。
- **Confidence (`confidence`)**:
  - **意味**: 抽出された事実・エビデンスの「確からしさ（根拠の確かさ）」。
  - **用途**: Auto-Pack かマニュアル確認が必要かの判断。

---

## 5. Public Path Contract

- **POSIX-separated**: プラットフォームによらず、常に `/` 区切り。
- **Repository-relative**: ワークスペースルートを基準とする相対パス。
- **一時ファイルの除外**: `.~*`, `~$*`, `*.swp`, `*.swo`, `.DS_Store`, `Thumbs.db` は完全除外。

---

## 6. Error Contract

エラー発生時は以下の構造化エラーを返却します（CLI は Exit Code と連動）。

```json
{
  "schemaVersion": 1,
  "ok": false,
  "error": {
    "code": "KNOWLEDGE_MISSING",
    "message": "Knowledge database not found in workspace: D:/git/codeprep",
    "suggestedAction": "Run 'codeprep status --format json' to check workspace readiness, or omit '--strategy knowledge' to use standard analysis."
  }
}
```

- **`code`**: 安定したエラーコード（`INVALID_ARGUMENTS`, `KNOWLEDGE_MISSING`, `REPOSITORY_UNAVAILABLE` 等）。
- **`suggestedAction`**: AI エージェントが自己回復できる実在する CLI コマンド。

---

## 7. Schema Versioning Policy

- **Compatible Change (schemaVersion 維持)**:
  - 任意のオプショナルフィールドの追加
  - 新しい reason code (kebab-case) の追加
  - 新しい warning / diagnostic 項目の追加
- **Breaking Change (schemaVersion のインクリメント)**:
  - 既存フィールドの名前変更または削除
  - フィールドの意味・型の変更
  - 必須フィールドの追加

---

## 8. Analysis API Contract (inspect / related / impact)

Phase 7N-C により公開された、対象指定型の構造化リポジトリ解析 API です。

### 8.1 Inspect Contract (`codeprep inspect` / `codeprep_inspect`)
```typescript
interface InspectTargetResult {
  readonly schemaVersion: 1;
  readonly ok: true;
  readonly repository: { readonly id: string; readonly rootPath: string };
  readonly result: {
    readonly target: ResolvedTargetDto;
    readonly relations: readonly CanonicalRelationDto[];
    readonly evidence: readonly CanonicalEvidenceDto[];
    readonly related: readonly CanonicalCandidateDto[];
  };
}
```

### 8.2 Related Contract (`codeprep related` / `codeprep_related`)
```typescript
interface RelatedTargetsResult {
  readonly schemaVersion: 1;
  readonly ok: true;
  readonly repository: { readonly id: string; readonly rootPath: string };
  readonly target: ResolvedTargetDto;
  readonly direction: 'outgoing' | 'incoming' | 'both';
  readonly depth: number;
  readonly count: number;
  readonly candidates: readonly CanonicalCandidateDto[];
}
```

### 8.3 Impact Contract (`codeprep impact` / `codeprep_impact`)
```typescript
interface ImpactAnalysisResult {
  readonly schemaVersion: 1;
  readonly ok: true;
  readonly repository: { readonly id: string; readonly rootPath: string };
  readonly target: ResolvedTargetDto;
  readonly count: number;
  readonly impactCandidates: readonly CanonicalCandidateDto[];
}
```
