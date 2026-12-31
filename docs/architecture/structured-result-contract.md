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

CLI の `context prepare --format json` は以下のエンベロープ構造で返します。他のコマンドと MCP ツールは、項目の構成が異なります（`inspect` / `related` / `impact` は「8. Analysis API Contract」を参照）。

```json
{
  "schemaVersion": "1",
  "task": "Fix payment retry policy",
  "workspace": "D:/git/codeprep",
  "result": {
    "decision": "MANUAL_SELECTION_REQUIRED",
    "confidence": { "level": "low", "score": 42, "reasons": [ ... ] },
    "requiresSelection": true,
    "strategy": "expanded",
    "candidates": [ ... ],
    "contextPack": null
  },
  "warnings": []
}
```

- **`schemaVersion`**: CLI の JSON 出力に含まれます。`context prepare` は文字列 `"1"`、それ以外は整数値 `1` です。MCP で持つのは `codeprep_inspect` / `codeprep_related` / `codeprep_impact` の結果です。
- **`ok`**: `inspect` / `related` / `impact` の結果（`true`）と構造化エラー（`false`）に含まれます。`context prepare` / `context pack` / `status` の成功結果にはありません。
- **`warnings`**: テキスト検索の警告（`RIPGREP_UNAVAILABLE: ...` / `RIPGREP_FAILED: ...` / `SEARCH_LINES_TRUNCATED: ...`）と、`inspect` / `related` / `impact` で上限により結果を切った場合の `RESULTS_TRUNCATED: ...`（「8.4 上限と順位」を参照）。`context prepare` と `codeprep_prepare_context` は、候補の `evidence` を省いた場合にも `RESULTS_TRUNCATED: ...` を返します（「3.2 Evidence DTO」を参照）。`context prepare`、`inspect` / `related` / `impact` と MCP の対応するツールは常に返し、問題がなければ `[]` です。`contextPack.warnings` はパック作成時の警告で、MCP の `codeprep_prepare_context` の `warnings` は両方を含みます。
- **`contextPack`**: `--pack` を指定し、`decision` が `AUTO_FAST_PACK` の場合のみ内容が入ります。
- **`workspace`**: `context prepare` の `workspace` と `status` の `workspaceRoot` は、`/` 区切りの絶対パスです。候補の `path` は相対パスです。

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
  readonly projectionRole?: string;   // 'PRIMARY' | 'SUPPORTING' | 'RECALL_RESERVE' (related / impact)
  readonly source?: string;           // 抽出元 ('deterministic' | 'semantic' | 'manual')
  readonly supportScore?: number;     // エビデンス支持度スコア
  readonly reasons: readonly string[];// kebab-case 正規化シグナル名
  readonly matchedTerms: readonly string[];
  readonly evidence: readonly CanonicalEvidenceDto[];
}
```

### 3.2 Evidence DTO

`context prepare`（CLI と `codeprep_prepare_context`）の候補の `evidence` は、候補ごとに最大 5 件です（指定できません）。6 件以上ある場合は、関連テスト（`relatedTest`）、依存（`dependency`）、共変更（`gitCoChange`、一緒に変更した回数の多い順）、その他の順に残し、残した根拠の並びは変えません。順位、`confidence`、`decision`、Context Pack は、省く前の根拠で決まります。省いた場合は、`warnings` に次の警告を 1 件追加します（`left out` は省いた件数の合計、`candidates affected` は省いた候補の数）。

```text
RESULTS_TRUNCATED: Evidence is limited to 5 items per candidate (left out: 12; candidates affected: 3). Run related or inspect on a candidate to see its dependencies and tests.
```

`related` / `inspect` で調べられるのは依存と関連テストで、省いた共変更は一覧に出ません。`codeprep_discover_entry_points` と Desktop の出力には、この上限はありません。
```typescript
interface CanonicalEvidenceDto {
  readonly id?: string;          // 一意識別子 (kind:path:relatedPath)
  readonly kind: string;        // context prepare: 'dependency' | 'relatedTest' | 'gitCoChange' | 'directoryProximity' | 'markdownLink' | 'symbolSupport'
                                // inspect / related / impact: 関係の種類 ('imports' | 'depends-on' | 'tests' など)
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

### 4.1 候補探索の順位

`context prepare`、`codeprep_prepare_context`、Desktop の候補探索に共通です。**順位は `rank` を使ってください。** `score` と `relevanceScore` は、ファイル名やシンボルなどの一致の強さを表す値で、並び順とは一致しないことがあります。

1. ファイル名、シンボル、指定ファイルの完全一致がある候補を、常に先に置きます。
2. それ以外は、一致の強さの順位と、パスと本文（先頭 60,000 文字。読むのは先頭 240,000 バイトまで。NUL を含むバイナリはパスだけ）の全文検索（BM25）の順位を合わせた点で並べます（Reciprocal Rank Fusion、k=60）。
3. コード以外（文書、テスト、設定、その他）は、点を 0.7 倍にします。候補からは外しません。依頼文がその種類を求めている場合（「テスト」「docs」「設定」など）は下げません。

全文検索だけで見つかった候補の `reasons` は `lexical-match` です。索引は呼び出しのたびにメモリ上で作り、保存しません。ファイルの一覧は他の機能と同じため、除外するファイルは読みません。

確信度の点差は、1 位の `score` と、2〜10 位の中で最も高い `score` の差で判定します。確信度と自動選択は、候補の件数の指定にかかわらず上位 10 件で判定するため、指定で変わりません。

---

## 5. Public Path Contract

- **POSIX-separated**: プラットフォームによらず、常に `/` 区切り。
- **Repository-relative**: ワークスペースルートを基準とする相対パス（`workspace` / `workspaceRoot` を除く）。
- **一時ファイルの除外**: `.~*`, `~$*`, `*.swp`, `*.swo`, `.DS_Store`, `Thumbs.db` は完全除外。

---

## 6. Error Contract

CLI は、`--json` または `--format json` を指定した実行でエラーが発生した場合、以下の構造化エラーを stdout に返却します（Exit Code と連動）。例は `codeprep inspect no/such/file.ts --format json`（終了コード 6）の出力です。MCP はこの形式ではなく、`isError: true` の `Error: <message>` を返します。

```json
{
  "schemaVersion": 1,
  "ok": false,
  "error": {
    "code": "TARGET_NOT_FOUND",
    "message": "File target not found: no/such/file.ts",
    "suggestedAction": "Run `codeprep commands --json` or verify the file path."
  }
}
```

- **`code`**: 安定したエラーコード（`UNEXPECTED_FAILURE`, `INVALID_ARGUMENTS`, `REPOSITORY_UNAVAILABLE`, `TARGET_NOT_FOUND`, `AMBIGUOUS_SYMBOL`, `SEARCH_UNAVAILABLE` 等）。`SEARCH_UNAVAILABLE` は、テキスト検索を実行できずシンボルの有無を判断できない場合です（終了コード 1。MCP では `Error: SEARCH_UNAVAILABLE: ...`）。
- **`suggestedAction`**: AI エージェントが自己回復するための手がかり。CLI コマンドの例、または次の操作を説明する文章。
- **`candidates`**（任意）: 選び直せる候補（`path` と、分かれば `line`）。候補があるとき（`AMBIGUOUS_SYMBOL`）だけ出力します。JSON 以外の表示では、stderr に `Candidate: <path>:<line>` を 1 行ずつ出します。MCP は、エラー文に候補のパスと `file` で選べることを加えます。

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
  readonly repository: { readonly id: string; readonly root: string; readonly rootPath?: string };
  readonly result: {
    readonly target: ResolvedTargetDto;
    readonly relations: readonly CanonicalRelationDto[];
    readonly evidence: readonly CanonicalEvidenceDto[];
    readonly related: readonly CanonicalCandidateDto[];
  };
  readonly warnings: readonly string[];
}
```

### 8.2 Related Contract (`codeprep related` / `codeprep_related`)
```typescript
interface RelatedTargetsResult {
  readonly schemaVersion: 1;
  readonly ok: true;
  readonly repository: { readonly id: string; readonly root: string; readonly rootPath?: string };
  readonly target: ResolvedTargetDto;
  readonly direction: 'outgoing' | 'incoming' | 'both';
  readonly depth: number; // 常に 1（指定は廃止。互換のためにフィールドを残す）
  readonly count: number;
  readonly candidates: readonly CanonicalCandidateDto[];
  readonly warnings: readonly string[];
}
```

### 8.3 Impact Contract (`codeprep impact` / `codeprep_impact`)
```typescript
interface ImpactAnalysisResult {
  readonly schemaVersion: 1;
  readonly ok: true;
  readonly repository: { readonly id: string; readonly root: string; readonly rootPath?: string };
  readonly target: ResolvedTargetDto;
  readonly count: number;
  readonly impactCandidates: readonly CanonicalCandidateDto[];
  readonly warnings: readonly string[];
}
```

### 8.4 上限と順位

CLI、MCP、Desktop の関連ファイル追加に共通です。

| 対象 | 上限 |
| :--- | :--- |
| 参照元ファイル（`inspect` / `related` / `impact`） | 30 件（指定できません） |
| `related` の `candidates` | `limit`（既定 20） |
| `inspect` の `related` | 20 件（指定できません） |
| `impact` の `impactCandidates` | `limit`（既定 25） |
| `impact` の共変更の文書 | 5 件（指定できません） |
| `impact` の間接的な依存 | 参照元のうち上位 3 件をたどり、10 ファイルまで（指定できません） |

- **順位**: 関係の点数が高い順です。点数が同じ場合は、解析対象と先頭から一致するディレクトリの数が多いファイルを先にし、それも同じならパスのコードポイント順です。`\` と `/` は区別しません。候補の一覧では、点数の次に役割（実装、テスト、設定、文書、その他）で並べ、そのあとに同じ規則を使います。`inspect` の `relations` の並び順は変わりません。
- **`related` の枠**: `limit` を超える場合は、依存先（`depends-on`）と参照元（テストを含む）に半分ずつ割り当てます。片方が足りなければ、残りはもう片方が使います。`limit` が奇数の場合の 1 件は、順位が最も高い候補の側に入ります。`limit` が 1 の場合は、順位が最も高い 1 件だけを返します（もう片方は返りません）。依存先でも参照元でもあるファイルは、依存先に数えます。返す候補の順序は順位のままです。
- **警告**: 上限で切った場合は、`warnings` に見つかった件数と返した件数を示します。切っていなければ出しません。検索の一部が失敗した場合や、間接的な依存を一部の参照元からしかたどっていない場合、確定できない件数は `at least N`（N 件以上）と書きます。

```text
RESULTS_TRUNCATED: Returned 20 of 47 related files (referencing files: 45 found, 30 used). Raise the limit to see more.
RESULTS_TRUNCATED: relations includes 30 of 169 referencing files (fixed limit).
RESULTS_TRUNCATED: related includes 20 of 169 related files (fixed limit).
RESULTS_TRUNCATED: Returned 25 of at least 189 impact candidates (referencing files: 169 found, 30 used; indirect dependents: at least 62 found, 10 used). Raise the limit to see more.
RESULTS_TRUNCATED: Indirect dependents were searched through only 3 of 30 eligible referencing files; more may exist.
```

`limit` を上げても、指定できない上限（参照元の 30 件など）を超える分は返りません。

### 8.5 シンボルの `impact` の範囲とメソッドの指定

CLI と MCP に共通です。

- **範囲の警告**: 対象がシンボルなら、参照元の件数に関係なく `warnings` に次の警告を 1 件追加します。調べるのは他のファイルからの直接の参照だけで、宣言のファイル内での使用と、その先の依存は調べません。件数は上限で切る前の、文書以外の参照元ファイルの数で、検索の一部が失敗した場合は `at least N` です。0 件の場合は `none were found`、0 件で検索の一部が失敗した場合は `the search for them was incomplete` と書きます。ファイル指定では出しません。

```text
ANALYSIS_SCOPE_LIMITED: Symbol impact covers direct references from other files only; uses inside the declaring file and dependents of the 12 referencing files were not searched. Run impact on those files, on the declaring file, or on the functions in them that use the symbol.
ANALYSIS_SCOPE_LIMITED: Symbol impact covers direct references from other files only, and none were found; uses inside the declaring file and their dependents were not searched. Run impact on the declaring file or on the functions in it that use the symbol.
```

- **メソッドの指定**: `impact` は `ClassName.methodName` をシンボルとして受け付けます（`inspect` と `related` は対象外です）。`target.name` は指定した形、`target.kind` は `method`、`target.location` はメソッドの宣言の行です。
  - 同名のクラスが複数ある場合は `AMBIGUOUS_SYMBOL` で、候補のパスを示すため（6 章）、`--file`（MCP は `file`）で選びます。クラスまたはメソッドの宣言がない場合は `TARGET_NOT_FOUND` です。メソッド名だけの指定も `TARGET_NOT_FOUND` です。
  - クラスを参照し、`.methodName` も含むファイルは `method-call`（100 点）、`.methodName` だけを含むファイルは `method-name-match`（35 点）です。クラスだけを参照するファイルは、クラス指定と同じ扱いです。
  - 次の宣言は見つからず `TARGET_NOT_FOUND` になります: 1 行で書いたクラス内のメソッド、型注釈付きの関数プロパティ（`run: () => void = ...`）、型引数を複数行に書いたメソッド、開き括弧 `{` を次の行に書くクラスのメソッド、クラスの宣言と同じ字下げの閉じ括弧 `}` がクラスの途中にある場合の、その行より後のメソッド。
  - `.methodName` は名前で探すため、別のクラスの同名メソッドが混ざることがあります。上の警告の末尾に `Method references are matched by name, so files that use a same-named method of another class may be included.` を加えます。

---

## 9. Context Pack のトークン上限

`context pack` / `context prepare --pack`、`codeprep_build_context_pack` / `codeprep_prepare_context`、Desktop のパックに共通です。

### 9.1 推定方法と対象
- **`manifest.budget.bytes`**: パック本文（`content`）の UTF-8 のバイト数。見出し、前置き、下記の一覧や注記を含みます。
- **`manifest.budget.estimatedTokens`**: `bytes / 4`（切り上げ）。実際のトークナイザーの値ではなく推定です。日本語は 1 文字（3 バイト）を 0.75 トークンと数えます。
- 対象は `content` だけです。JSON の出力（`manifest` などを含む全体）の大きさは数えません。このため `--format json` と `--format markdown` で値は同じです。`--format markdown` の出力は `content` そのものです（標準出力では末尾に改行が 1 つ付きます）。`context prepare --format markdown` が `content` の前に出力する候補の一覧などは含みません。

### 9.2 上限を超える場合
- 優先度の低いファイルから、ファイル単位で外します。ファイルの途中では切りません。残す優先度は役割（`target` > `dependency` > `repositoryRule` > `test` > `architecture` > `specification` > `supporting`）、次にスコアの高い順、次にパス順です。`entries`、`content`、`omittedEntries` に並ぶ順は、この優先度とは別で、`dependency` を `specification` の後に置きます。
- 外したファイルは `manifest.omittedEntries`（`entries` と同じ形式）に入り、`content` の末尾と Desktop の Manifest にも一覧を出します。`manifest.entries` は、外した後に残ったファイルです。外したファイルがなければ `omittedEntries` はありません。
- 指定した起点（`role: "target"`）は外しません。起点以外をすべて外しても超える場合は、そのまま出力し、`manifest.budget.withinLimit` を `false` にして、`content` の末尾に `## Token Limit Exceeded` を付けます。
- 読めないファイルは、本文を含めずに続行します。

### 9.3 依存先の解決

パックの `dependency`、`inspect` / `related` の `depends-on`（`codeprep_inspect` / `codeprep_related`、Desktop の関連ファイル追加を含む）、`context prepare` の候補の `evidence`（`kind: "dependency"`）の `relatedPath`、候補探索（Git の差分・コミット指定）の依存の追加、Desktop の出力に共通です。

- 起点が `from '…'` / `import '…'` で指定する相対パス（`./`、`../`、`.`、`..`）を、リポジトリのファイル一覧にある実在のファイルに解決します。一覧にないものは載せません。起点自身は載せず、同じファイルは 1 回だけ載せます。パックでは、ほかの起点も依存先に数えません。
- 試す順は、書かれたとおりのファイル、拡張子の補完、ディレクトリの `index` ファイルです。`.js` / `.jsx` / `.mjs` / `.cjs` の指定は、`.ts` / `.tsx` / `.mts` / `.cts`（と型定義）にも解決します。TypeScript のファイルからの指定では、この元のソースを先に選びます。
- 次は依存先になりません: パッケージ名や tsconfig の `paths` などの別名、`import()` と `require()`、解析対象のフォルダーの外、`.gitignore` などで一覧にないファイル、`package.json` の `main` で指すディレクトリ、`?raw` などの接尾辞が付いた指定、大文字と小文字がファイル名と違う指定。

## 除外するファイル

既定の除外（依存やビルドのフォルダー、`.env` などの環境設定ファイル、鍵ファイル）と `.gitignore` の対象は、CLI、MCP、Desktop の一覧、候補、テキスト検索に出ません。

環境設定ファイルと鍵ファイルとして除外する名前は次のとおりです。大文字と小文字は区別しません。

- `.env` と、`.env.` で始まるすべてのファイル（`.env.local`、`.env.staging`、`.env.production.local` など）
- `*.pem`、`*.key`、`*.p12`、`*.pfx`、`*.jks`、`*.keystore`
- `id_rsa`、`id_ecdsa`、`id_ed25519`

見本の `.env.example`、`.env.sample`、`.env.template` は除外しません（`.env.example.local` のように後ろに続きがあるものは除外します）。見本も、`.gitignore` の対象や除外するフォルダーの中にあれば除外します。

Git に登録済みで `.gitignore` にも当たるファイルは、Git と同じく除外しません（`.env` と鍵のファイルは登録済みでも除外します）。ただし、テキスト検索（ripgrep）はこのファイルを読まないため、検索の結果には出ません。

Git のリポジトリでないフォルダーや Git を使えない場合は、開いたフォルダーの `.gitignore` だけを読みます。下位フォルダーの `.gitignore`、`[ ]` や `\` を使う行、除外済みフォルダー内の `!` 行は、Git と結果が異なります。

CLI と MCP で `.env` や鍵のファイルを名指しした場合（`context pack` の `--file`、`inspect` / `related` / `impact` の対象と `--file`、対応する MCP ツール）は、中身を読まずに `File is excluded from repository analysis: <path>` で失敗します。解析コマンドのエラーコードは `TARGET_NOT_FOUND` です。
