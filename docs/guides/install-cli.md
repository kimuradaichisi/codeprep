# CodePrep CLI インストール・運用ガイド

本ドキュメントでは、CodePrep CLI を npm pack 経由でローカルビルド・インストールし、外部リポジトリから自律型コーディングエージェント用のツールとして実行する手順を説明します。

---

## 1. 前提条件 (Requirements)

- **Node.js**: `v22.0.0` 以上
- **ripgrep**: `rg` コマンドが PATH にあること（同梱していません）
- **コマンドの探し方**: `rg` と `git` は PATH の絶対パスの項目から探します。相対パスや空の項目、解析対象のフォルダーの中にある実行ファイルは使いません。Windows では `.exe` / `.com` が必要です（`.cmd` / `.bat` は使いません）
- **OS**: Windows / Linux / macOS (クロスプラットフォーム対応)
- **パッケージマネージャー**: `npm` (`v9.0.0` 以上推奨)

### ripgrep がない場合の影響

CodePrep のテキスト検索は PATH 上の `rg` を呼び出します。`rg` がない場合、検索は実行されず、結果は不完全になります。CLI と MCP は、結果の `warnings` に `RIPGREP_UNAVAILABLE: ...` を返します（警告がないときは `[]`）。

| コマンド | 影響 |
| :--- | :--- |
| `context prepare` | 本文検索による候補が抜ける。確信度は `low`（10、理由 `searchUnavailable`）になり、Context Pack は自動生成されない（終了コード 0） |
| `inspect` / `related` / `impact`（ファイル指定） | 参照元（incoming）の関係が欠ける。`related` / `impact` は 0 件になる場合がある（終了コード 0） |
| `inspect` / `related` / `impact`（シンボル指定） | 宣言を検索できず `SEARCH_UNAVAILABLE`（終了コード 1） |
| `status` | `textSearch` が `"missing"` になり、`diagnostics` に理由が入る（終了コード 0） |
| `context pack` / `commands` | 出力は変わらない |

`rg` はあるが検索の実行に失敗した場合は、`RIPGREP_FAILED: ...` を返します（確信度は変わりません）。利用前の確認には `codeprep status` または `rg --version` を使います。

---

## 2. ビルド & パッケージング (Build & Pack)

CodePrep リポジトリのルートディレクトリで以下を実行します。

```bash
# 1. 依存関係の解決
npm install

# 2. プロダクション用バンドルビルド
npm run build

# 3. npm pack による tarball 生成
npm pack
```

実行後、ルートディレクトリに `codeprep-<version>.tgz`（約 2.3MB）が生成されます。

---

## 3. ローカル Tarball インストール (Local Install)

### 以前の版 (v0.11.0 以前) を入れている場合

パッケージ名が `codeprep-vscode` から `codeprep` に変わりました。同じ `codeprep` コマンドが重なるため、先に古いパッケージを削除します。

```bash
npm uninstall -g codeprep-vscode
```

### グローバルインストール (PATH 経由でシステム全体から使用)

```bash
npm install -g ./codeprep-<version>.tgz
```

Windows 環境または POSIX 環境の PATH に `codeprep` コマンドが配置されます。

---

## 4. 動作検証 (Verify)

任意の作業ディレクトリ（CodePrep 以外の外部リポジトリなど）に移動して動作を確認します。

```bash
# 1. バージョン確認
codeprep --version
# 出力例: codeprep 0.12.0

# 2. 全体ヘルプの確認
codeprep --help

# 3. 機械可読コマンド一覧の取得 (JSON)
codeprep commands --json

# 4. カレントワークスペースのバインド状態確認
codeprep status --format json
```

---

## 5. アンインストール (Uninstall)

```bash
npm uninstall -g codeprep
```

アンインストール後、`where codeprep` (Windows) または `which codeprep` (Linux/macOS) でバイナリが削除されていることを確認できます。

---

## 6. クリーン再インストール検証 (Clean Reinstall Test)

グローバル環境のキャッシュや残存設定に依存しないことを保証するため、以下の順でクリーン検証を実施できます:

```bash
npm uninstall -g codeprep
npm install -g ./codeprep-<version>.tgz
codeprep --version
```

---

## 7. 既知の制約事項 (Known Limitations)

- **npm Registry 未公開 (Phase 7M-B 時点)**: 現在はローカル tarball による配布・利用を標準としています（将来フェーズでレジストリ公開予定）。
- **Node.js 22+ 必須**: パッケージの `engines` は Node 22 以上を指定しています。
- **ripgrep 必須**: 同梱していません（「1. 前提条件」を参照）。
- **MCP サーバーとの分離**: MCP サーバーは現時点でスタンドアロン実行形式で提供されており、同一パッケージ配布は DEFER としています。
