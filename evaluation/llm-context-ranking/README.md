# CodePrep Context Ranking PoC (Ollama Ornith / Gemini)

CodePrep の既存解析結果（`inspect` / `related` / `impact`）を小型ローカルLLM（Ollama / Ornith 9B）またはクラウドモデル（Gemini 2.5 Flash）へ渡し、**候補の再順位付け（Reranking）や調査要否判定の増分価値を定量評価**するための検証用ハーネスです。

---

## 1. 責務境界と基本方針

- **CodePrep Core は非改変**: 既存の公開 CLI/MCP API やパーサー・解析ロジックは一切変更しません。
- **入力は既存 JSON**: CodePrep が出力した Raw JSON（`inspect.json`, `related.json`, `impact.json`）をそのまま Normalizer 経由で入力します。
- **候補プール固定**: LLM は与えられた候補の順序変更のみを行い、候補の追加・削除は行いません。
- **非RAG構成**: RAG インデックスを構築せず、LLM 単体の文脈理解・推論価値を分離測定します。

---

## 2. 前提条件と環境セットアップ

### Ollama (Ornith 9B) の準備（標準）

1. Ollama がローカルで稼働していることを確認（初期エンドポイント: `http://127.0.0.1:11434`）:
   ```powershell
   ollama list
   ```
2. 利用可能なモデル名を確認します。デフォルトは `ornith-1.5-agent:9b` です。別のモデルを使用する場合は `--model <name>` で指定します。

### Gemini 2.5 Flash の準備（任意・明示承認制）

- デフォルトでは Gemini への通信は行われません。
- 送信を明示的に許可する場合のみ、`--allow-paid` オプションを付与し、環境変数 `GEMINI_API_KEY` を設定します:
  ```powershell
  $env:GEMINI_API_KEY = "your-api-key"
  ```

---

## 3. 実行方法 (Windows PowerShell)

### Step 1: 実リポジトリから CodePrep 解析結果を出力（例: Changesets）

```powershell
cd D:\git\changesets
New-Item -ItemType Directory -Force .\codeprep-output | Out-Null

codeprep inspect readConfig --type symbol --file packages/config/src/parse.ts -w D:/git/changesets --format json --output .\codeprep-output\readConfig-inspect.json --quiet
codeprep related readConfig --type symbol --file packages/config/src/parse.ts -w D:/git/changesets --format json --output .\codeprep-output\readConfig-related.json --quiet
codeprep impact readConfig --type symbol --file packages/config/src/parse.ts -w D:/git/changesets --format json --output .\codeprep-output\readConfig-impact.json --quiet
```

### Step 2: 評価実験の実行

```powershell
cd D:\git\codeprep

# A: Deterministic baseline（外部通信なし、CodePrepの既存順位）
npx ts-node evaluation/llm-context-ranking/run.ts `
  --provider deterministic `
  --task "Assess impact of changes to readConfig" `
  --inspect D:\git\changesets\codeprep-output\readConfig-inspect.json `
  --related D:\git\changesets\codeprep-output\readConfig-related.json `
  --impact D:\git\changesets\codeprep-output\readConfig-impact.json `
  --output D:\Users\kimur\Downloads\CodePrep-eval

# B: Ollama / Ornith（AとBを順次比較実行）
npx ts-node evaluation/llm-context-ranking/run.ts `
  --provider ollama --model ornith-1.5-agent:9b `
  --task "Assess impact of changes to readConfig" `
  --inspect D:\git\changesets\codeprep-output\readConfig-inspect.json `
  --related D:\git\changesets\codeprep-output\readConfig-related.json `
  --impact D:\git\changesets\codeprep-output\readConfig-impact.json `
  --output D:\Users\kimur\Downloads\CodePrep-eval

# C: 全プロバイダ比較（A + B + C、Gemini利用時は明示許可必須）
$env:GEMINI_API_KEY = "<your-key>"
npx ts-node evaluation/llm-context-ranking/run.ts `
  --provider all --model ornith-1.5-agent:9b --allow-paid `
  --task "Assess impact of changes to readConfig" `
  --inspect D:\git\changesets\codeprep-output\readConfig-inspect.json `
  --related D:\git\changesets\codeprep-output\readConfig-related.json `
  --impact D:\git\changesets\codeprep-output\readConfig-impact.json `
  --gold evaluation/llm-context-ranking/fixtures/gold-sample.json `
  --output D:\Users\kimur\Downloads\CodePrep-eval
```

---

## 4. 出力成果物

指定された出力ディレクトリに以下のファイルが生成されます：

- `snapshot.json`: 入力から正規化された候補と Evidence のスナップショット
- `baseline.json`: Deterministic baseline の評価結果
- `ollama-result.json`: Ollama (Ornith 9B) の再順位付け結果
- `gemini-result.json`: Gemini 2.5 Flash の結果（実行時のみ）
- `comparison.json`: 各プロバイダの定量メトリクス比較データ
- `report.md`: 定量マトリクス、観察（Observation）、仮説（Hypothesis）、推奨（Recommendation）を含む総合レポート
