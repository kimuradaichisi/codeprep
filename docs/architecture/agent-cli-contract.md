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

上記にないコマンド名はエラーになりません。引数は `context prepare` のタスク記述として解釈されます（例: `codeprep knowledge status` は、タスク「knowledge status」の候補探索を実行して終了コード 0 を返します）。コマンドの有無は `codeprep commands --json` で確認してください。

`context prepare` は `--strategy`、`--intent`、`--scope`、`--scope-target`、`--file` / `--anchor-file`、`--symbol`、`--max-files`、`--max-tokens`、`--explicit-path` を受け付けますが、現行実装は結果に反映しません。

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
| `5` | `REPOSITORY_UNAVAILABLE` | 対象ワークスペースが不在、または読み取り不可（定義のみ。現行実装はこの終了コードを返さない） |
| `6` | `ENTITY_NOT_FOUND` | `inspect` / `related` / `impact` で指定されたファイルやシンボルが存在しない（`error.code` は `TARGET_NOT_FOUND`） |

次の場合は、終了コード 1（`UNEXPECTED_FAILURE`）になります。

- `context prepare` でタスク記述がない、または `--format` / `--strategy` / `--intent` / `--scope` の値が無効
- `context pack` の `--file` が存在しない、またはワークスペースの外を指している

### 存在しないワークスペースを指定した場合
現行実装はワークスペースの存在を検査しません。`--workspace` に存在しないパスを指定すると次の結果になります。

| コマンド | 終了コード | 結果 |
| :--- | :---: | :--- |
| `status` | `0` | `workspaceBound: true`、`repositoryIndex` / `knowledgeIndex` / `semanticIndex` はすべて `"missing"`（`textSearch` はワークスペースに依存しない） |
| `context prepare` | `0` | `candidates: []`、`warnings` に `RIPGREP_FAILED` |
| `context pack` | `1` | `UNEXPECTED_FAILURE`（`Entry point not found: <file>`） |
| `inspect` / `related` / `impact`（ファイル指定） | `6` | `TARGET_NOT_FOUND` |
| `inspect` / `related` / `impact`（シンボル指定） | `1` | `SEARCH_UNAVAILABLE`（`--file` 指定時は `TARGET_NOT_FOUND`、終了コード 6） |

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
`suggestedAction` は次の操作の手がかりです。CLI コマンドの例のほか、`Specify the declaring file with --file.` のような文章の場合があります。

### テキスト検索（ripgrep）の警告と状態
- `context prepare`、`inspect`、`related`、`impact`、MCP の対応するツールと `codeprep_discover_entry_points` は、`warnings: string[]` を常に返します。問題がなければ `[]` です。
- 各警告は固定のコードで始まります。`RIPGREP_UNAVAILABLE:`（`rg` が PATH にない）と `RIPGREP_FAILED:`（検索の実行に失敗）です。どちらの場合も、結果は不完全な可能性があります。
- `RIPGREP_UNAVAILABLE` のとき、確信度は `low`、score は `10`、理由に `searchUnavailable` が入り、`AUTO_FAST_PACK` は選ばれません。`RIPGREP_FAILED` は確信度を変えません。
- シンボル指定で、警告があり一致が 0 件の場合は `SEARCH_UNAVAILABLE` です。MCP では `Error: SEARCH_UNAVAILABLE: ...` になります。
- `status` は `textSearch`（`ready` / `missing` / `error`、`rg --version` で判定）を返し、`ready` 以外では `diagnostics` に理由が入ります。

## 7. Non-interactive First
エージェント利用において、CLI が対話プロンプト（ユーザー入力を促してハングする状態）に入ることを排除します。
入力が不足している場合は対話で尋ねず、直ちに終了します。`context pack` と `inspect` / `related` / `impact` は `INVALID_ARGUMENTS`（終了コード 2）、`context prepare` は `UNEXPECTED_FAILURE`（終了コード 1）と `suggestedAction` を返します。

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
| `context pack` | `codeprep_build_context_pack` | `BuildTaskContextUseCase` | `strategy` が `auto` または省略の場合、CLI は `standard`、MCP は候補の確信度から決定する |
| `inspect` | `codeprep_inspect` | `InspectRepositoryTargetUseCase` | 同じ結果モデル |
| `related` | `codeprep_related` | `RelatedRepositoryTargetsUseCase` | 同じ結果モデル |
| `impact` | `codeprep_impact` | `AnalyzeImpactUseCase` | 同じ結果モデル |
| （なし） | `codeprep_discover_entry_points` | `DiscoverEntryPointCandidatesUseCase` / `EnrichEntryPointCandidatesUseCase` | MCP のみ |

MCP のエラーは構造化 JSON ではなく、`isError: true` の `Error: <message>` で返します。`codeprep_prepare_context` の `intent` / `anchors` / `scope` / `strategy` / `explicitPaths` / `budget.maxFiles` は、CLI と同じく結果に反映しません。

## 10. Backward Compatibility (後方互換性)
既存の `npm run context -- --task "..."` や各種フラグ（`--goal`, `--file`, `--anchor-file`, `--symbol`, `-w`, `-o`）は `context prepare` のエイリアスとして完全な後方互換性を保証します。
破壊的変更を行わずに段階的な移行を可能としています。
ただし、アンカー指定（`--file`, `--anchor-file`, `--symbol`）は受け付けるだけで、現行実装は結果に反映しません。
