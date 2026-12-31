# CodePrep CLI Agent Interface & Architecture Contract

## 1. 概要 (CLI as Agent Interface)
CodePrep は、リポジトリ解析とコンテキスト生成能力を AI エージェントや自動化パイプラインへ提供するツールです。
本アーキテクチャでは、CLI をシェルから安全・安定・非対話で操作可能な「Agent 向け第一級インターフェース」として定義します。
Desktop UI はインスペクタ・エクスプローラ・可視化を担い、CLI および MCP は自律実行・再現可能ワークフロー・機械可読出力を担います。

## 2. Command Taxonomy (分類体系)
CLI は関心事とワークフローに基づいて以下の4系統に体系化されています。

| Category | 代表コマンド | 責務 |
| :--- | :--- | :--- |
| `system` | `commands` | カタログ自己探索、利用可能コマンドのメタデータ取得 |
| `repository` | `status` | ワークスペース・ファイルスキャン・インデックス準備状態の診断 |
| `context` | `context prepare` | タスク記述に基づく候補の探索と Context Pack 生成 |
| `context` | `context pack` | 選択ファイル群からの明示的 Context Pack バンドル構築 |
| `analysis` | `inspect` / `related` / `impact` | ファイル・シンボルの関係、関連候補、影響候補の解析 |

上記にないコマンド名は `INVALID_ARGUMENTS`（終了コード 2）です。コマンドの有無は `codeprep commands --json` で確認してください。コマンド名もオプションもない `codeprep "<タスク>"` は使えません。`codeprep --task "<タスク>"` と `codeprep context --task "<タスク>"` は `context prepare` として動作します。

### 引数の解釈
- 受け付ける指定は、Command Catalog のコマンドごとのオプションと、全コマンド共通の `--help` / `-h`、`--version` / `-v`、`--json` です。値は `--name value` と `--name=value` のどちらでも指定できます。
- 次はすべて `INVALID_ARGUMENTS`（終了コード 2）です: 未知のオプション、値の欠落、選択肢の範囲外、正の整数でない数値、1 回だけ指定できるオプションの異なる値での重複、使われない位置引数。
- `--task` と `--goal` は、次の引数が `-` で始まってもそのまま値にします。
- `--help` と `--version` は、ほかの指定に誤りがあっても優先します。

### `context prepare` の指定
- `--file` / `--anchor-file` / `--explicit-path`: ワークスペース内の相対パスを指定します。候補に必ず含まれます（`manual-pin`）。存在しないファイルは `TARGET_NOT_FOUND`（終了コード 6）、ワークスペース外・ディレクトリ・解析対象外のファイルは終了コード 2 です。候補数の上限より多く指定した場合も終了コード 2 です。
- `--max-files`: 返す候補数の上限（既定 10）。確信度と `decision` は、上限が 10 未満でも既定の 10 件で判定するため、上限を下げても変わりません。例外として、指定ファイルに押し出されて自動選択の対象が候補に残らない場合は、`MANUAL_SELECTION_REQUIRED` になります。MCP の `maxCandidates` と `budget.maxFiles` も同じです。
- `--max-tokens`: パックのトークン上限（既定 40000）。`manifest.budget.limit` に反映されます。超える場合はファイル単位で外します（[Structured Result Contract の 9 章](structured-result-contract.md#9-context-pack-のトークン上限)）。`context pack` の `--token-limit`、MCP の `tokenLimit` / `budget.maxTokens` も同じです（MCP で両方を指定した場合は `tokenLimit` を使います）。パックは `--pack` を指定し、`decision` が `AUTO_FAST_PACK` の場合にだけ出力されます。

### 廃止した指定
次の指定は廃止しました。使うと終了コード 2 になります（MCP ではエラー）。

| 指定 | 代わりの方法 |
| :--- | :--- |
| `context prepare` の `--intent` | タスク文に書く |
| `context prepare` の `--scope` / `--scope-target` | タスク文に書くか、`--file` で指定する |
| `context prepare` の `--symbol` / `--anchor-symbol` | タスク文に書くか、`inspect <name> --type symbol` を使う |
| `context prepare` の `--strategy`（位置引数の `standard` / `fast` を含む） | 確信度から自動で決まる。明示する場合は `context pack --strategy` |
| `context pack --strategy auto` | 省略する（既定は `standard`） |
| `inspect` / `related` / `impact` の `--format text` | `--format` を省略する（JSON のみ） |
| `related` の `--depth`（MCP の `codeprep_related` の `depth`） | 省略する。探索の深さは指定できない |

`related` の結果の `depth` は、互換のために残しています。値は常に 1 です。ファイル指定では直接の関係だけを返します。シンボル指定では、再エクスポートと同名のラッパーを最大 3 段までたどるため、それらを経由する関係も含みます。

## 3. Canonical Command Catalog (Single Source of Truth)
CLI コマンド仕様の二重管理を防ぐため、`apps/cli/catalog/commandCatalog.ts` の `CANONICAL_COMMAND_CATALOG` を Single Source of Truth (SSoT) とします。
- **自動生成対象**:
  - `codeprep commands --json`: エージェントが実行時に自律探索可能な構造化 JSON
  - `codeprep <command> --help`: 端末向けヘルプ
  - `docs/reference/cli-reference.md`: 公式 CLI リファレンスドキュメント
- **更新プロトコル**:
  - 新規コマンド追加やオプション変更時は、まず Catalog を更新し、ハンドラ実装とテストを追加後、`npm run cli:docs` を実行してドキュメントを同期します。
  - 品質ゲート `npm run cli:docs:check` により、ドキュメントのドリフト（乖離）を機械的に 0 に保ちます。

## 4. Agent-oriented Output Contract (stdout / stderr)
エージェントがシェルパイプラインや自動パースで安全に結果を解釈できるよう、厳格な入出力契約を定めます。

- **stdout (標準出力)**:
  - 正常終了時は結果データのみを出力（JSON、Markdown、または `status --format text` などのテキスト）。詳細は [Structured Result Contract](structured-result-contract.md) を参照。
  - machine-readable JSON の stdout に進捗ログ、デバッグログ、警告テキストを混入させることは **BLOCKER** として厳禁。
- **stderr (標準エラー出力)**:

  - 診断メッセージ、進捗通知（`[codeprep-cli] ...`）、エラー詳細（`[codeprep-cli:error] ...`）のみを出力。JSON モードでは、エラー詳細は stderr ではなく stdout の構造化 JSON で返します。
- **Quiet Mode**:
  - `--quiet` フラグ指定時は、stderr への非必須メッセージを抑制。
- **Output File**:
  - `--output <path>` 指定時は、結果を指定ファイルへ直接保存し、stdout には出力しない。

## 5. JSON Schema Versioning
CLI の機械可読 JSON 出力は、トップレベルに `schemaVersion` を保持します。
- `commands --json`: `schemaVersion: 1`
- `status --format json`: `schemaVersion: 1`
- `context prepare --format json`: `schemaVersion: '1'`（文字列、`CliContextResult`）
- `context pack --format json`: `schemaVersion: 1`
- `inspect` / `related` / `impact`: `schemaVersion: 1`
- 構造化エラー: `schemaVersion: 1`

## 6. Exit Code Contract
CLI は終了コードを一意に標準化し、エージェントがプログラムから即座に判定できるようにします。

| Exit Code | 定数名 | 意味 |
| :---: | :--- | :--- |
| `0` | `SUCCESS` | 正常完了 |
| `1` | `UNEXPECTED_FAILURE` | 想定外のエラー、ランタイム例外。シンボルを検索できなかった場合（`error.code` は `SEARCH_UNAVAILABLE`） |
| `2` | `INVALID_ARGUMENTS` | 必須引数不足、無効なオプション値、曖昧なシンボル指定（例外は下記） |
| `3` | — | 欠番（v0.8.28 で廃止、再利用しない） |
| `4` | — | 欠番（v0.8.28 で廃止、再利用しない） |
| `5` | `REPOSITORY_UNAVAILABLE` | 対象ワークスペースが不在、読み取り不可、またはディレクトリではない（`commands` 以外の全コマンド） |
| `6` | `ENTITY_NOT_FOUND` | `inspect` / `related` / `impact` で指定されたファイルやシンボル、`context prepare` / `context pack` の `--file` が存在しない（`error.code` は `TARGET_NOT_FOUND`） |

引数の検査（終了コード 2）は、ワークスペースの検査（終了コード 5）より先に行います。MCP サーバーは、`--workspace` が利用できない場合は起動せず、終了コード 5 で終了します。

### 構造化エラーレスポンス (JSON Mode)
`--json` または `--format json` の実行環境でエラーが発生した場合（例: `codeprep context pack --format json`）、stdout に次の構造化 JSON を出力し、対応する非ゼロ終了コードで終了します:
```json
{
  "schemaVersion": 1,
  "ok": false,
  "error": {
    "code": "INVALID_ARGUMENTS",
    "message": "Option --task is required for context pack",
    "suggestedAction": "codeprep context pack --task \"<task>\" --file \"<path>\""
  }
}
```
`AMBIGUOUS_SYMBOL` では、任意の項目 `error.candidates`（`path` と、分かれば `line`）に候補が入ります。
`suggestedAction` は次の操作の手がかりです。CLI コマンドの例のほか、`Specify the declaring file with --file.` のような文章の場合があります。

### テキスト検索（ripgrep）の警告と状態
- `context prepare`、`inspect`、`related`、`impact`、MCP の対応するツールと `codeprep_discover_entry_points` は、`warnings: string[]` を常に返します。問題がなければ `[]` です。
- 各警告は固定のコードで始まります。`RIPGREP_UNAVAILABLE:`（`rg` が PATH にない）と `RIPGREP_FAILED:`（検索の実行に失敗）です。どちらの場合も、結果は不完全な可能性があります。一致する行が 1,000 行を超えるファイルは、先頭の 1,000 行だけを調べ、`SEARCH_LINES_TRUNCATED:` を付けます（大きなデータファイルなど）。候補探索はファイル名だけを調べるため、この警告は出ません。
- `RIPGREP_UNAVAILABLE` のとき、確信度は `low`、score は `10`、理由に `searchUnavailable` が入り、`AUTO_FAST_PACK` は選ばれません。`RIPGREP_FAILED` は確信度を変えません。
- シンボル指定で、警告があり一致が 0 件の場合は `SEARCH_UNAVAILABLE` です。MCP では `Error: SEARCH_UNAVAILABLE: ...` になります。
- `status` は `textSearch`（`ready` / `missing` / `error`、`rg --version` で判定）を返し、`ready` 以外では `diagnostics` に理由が入ります。

### 上限で結果を切ったときの警告
`inspect`、`related`、`impact` と対応する MCP ツールは、上限で結果を切ると、`warnings` に `RESULTS_TRUNCATED:` で始まる警告を返します。見つかった件数と返した件数を示し、CLI と MCP で同じ文言です。上限、順位、`related` の枠の分け方は、[Structured Result Contract の 8.4](structured-result-contract.md#84-上限と順位) を参照してください。

`context prepare` と `codeprep_prepare_context` は、候補ごとの `evidence` を最大 5 件にし、省いた場合は `RESULTS_TRUNCATED:` の警告を 1 件返します。詳しくは [Structured Result Contract の 3.2](structured-result-contract.md#32-evidence-dto) を参照してください。

### シンボルの `impact` の範囲とメソッドの指定
`impact` と `codeprep_impact` は、シンボルの影響が他のファイルからの直接の参照に限られることを `ANALYSIS_SCOPE_LIMITED:` で始まる警告で返し、`ClassName.methodName` でメソッドを指定できます。詳細は [Structured Result Contract の 8.5](structured-result-contract.md#85-シンボルの-impact-の範囲とメソッドの指定) を参照してください。

## 7. Non-interactive First
エージェント利用において、CLI が対話プロンプト（ユーザー入力を促してハングする状態）に入ることを排除します。
入力が不足している場合は対話で尋ねず、直ちに終了します。`INVALID_ARGUMENTS`（終了コード 2）と `suggestedAction` を返します。

## 8. stdin / stdout Composition
シェルパイプラインによる連携をサポートします:
```bash
echo "Add validation to user auth" | codeprep context prepare --stdin --format json
```
`--stdin` オプションにより、標準入力から直接タスク記述を流し込むことが可能です。

## 9. MCP / CLI Mapping & Parity
CLI と MCP は同一のドメイン・ユースケース層を共有する Adapter です。

| CLI Command | MCP Tool | Shared UseCase | 差異 |
| :--- | :--- | :--- | :--- |
| `status` | `codeprep_workspace_status` | `checkMcpStatus` | CLI の出力のみ `schemaVersion` を持つ |
| `context prepare` | `codeprep_prepare_context` | `PrepareTaskContextUseCase` | 出力の構造が異なる。MCP の出力は `schemaVersion` を持たず、`maxCandidates` / `enrichTopN` / `tokenLimit` を指定できる |
| `context pack` | `codeprep_build_context_pack` | `BuildTaskContextUseCase` | `strategy` を省略した場合、CLI は `standard`、MCP は `auto`（候補の確信度から決定）。CLI の `auto` は廃止 |
| `inspect` | `codeprep_inspect` | `InspectRepositoryTargetUseCase` | 同じ結果モデル |
| `related` | `codeprep_related` | `RelatedRepositoryTargetsUseCase` | 同じ結果モデル |
| `impact` | `codeprep_impact` | `AnalyzeImpactUseCase` | 同じ結果モデル |
| （なし） | `codeprep_discover_entry_points` | `DiscoverEntryPointCandidatesUseCase` / `EnrichEntryPointCandidatesUseCase` | MCP のみ |

MCP のエラーは構造化 JSON ではなく、`isError: true` の `Error: <message>` で返します。

### MCP の入力の検査
各ツールの `inputSchema`（`tools/list` で取得できます）にない指定は、無視せずにエラーにします（破壊的変更）。
- エラーになるもの: 未知の項目（入れ子を含む）、型の不一致（`null` を含む）、選択肢の範囲外、必須項目の欠落、空白だけの文字列、整数でない数値、範囲外の数値（丸めません）。
- 数値の範囲: `maxCandidates` と `budget.maxFiles` は 1〜50。`enrichTopN` は `codeprep_discover_entry_points` が 1〜20、`codeprep_prepare_context` が 1 以上。`tokenLimit` は 1000 以上、`budget.maxTokens` は 500 以上。`limit` は 1 以上。
- 組み合わせ: `goal` と `task` はどちらか一方だけを指定します。`file` は `targetType: "symbol"` の場合にだけ指定できます。
- `codeprep_inspect` の `limit` は、効果がなかったため廃止しました。返す関係の数は指定できません。
- `codeprep_discover_entry_points` の確信度と `suggestedPackStrategy` は、`maxCandidates` が 10 未満でも既定の 10 件で判定します。
- 引数（`arguments`）を省略した呼び出しは、`{}` と同じです。`_meta` は `arguments` の中ではなく、リクエストの `params` に指定します。

MCP サーバーの起動引数は `--workspace <path>`（`-w`、`--workspace=<path>`）だけです。値の欠落、未知の引数、異なる値の重複は、終了コード 2 で終了します。`codeprep_prepare_context` は、`anchors`（`kind: "file"` のみ）と `explicitPaths` を CLI の `--file` と同じく扱い、`budget.maxFiles` を候補数の上限にします（`maxCandidates` があればそちらを優先）。`intent` / `scope` / `strategy` と `file` 以外の `anchors` は廃止し、指定するとエラーになります。

## 10. Backward Compatibility (後方互換性)
`npm run context -- --task "..."`、`--goal`、`--file`、`--anchor-file`、`-w`、`-o` は、引き続き `context prepare` として使えます。廃止した指定、未知のコマンド、コマンドもオプションもない `codeprep "<タスク>"` は、エラーになります（破壊的変更）。
