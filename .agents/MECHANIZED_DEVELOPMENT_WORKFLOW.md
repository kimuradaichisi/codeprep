# 🤖 Mechanized Development Workflow (Canonical Policy)

本書は CodePrep プロジェクトにおける、すべての AI エージェント（Claude Code, Gemini / Antigravity, Codex, OpenCode 等）および人間の開発者が遵守すべき共通の開発実行ポリシーである。

---

## 1. 基本原則 (Mechanization Principle)

> **If a task step is deterministic, repeatable, and already understood, move it from the agent workflow into a script / tool / quality gate.**
> （手順が分かった決定論的作業をAIエージェントに手作業で繰り返させない。AIエージェントは未形式化部分、設計判断、コード実装、Failure解析に集中させる。）

- **Machine（Harness）の責務**:
  - 再現可能な手順の実行
  - 変更ファイルと影響テストの自動検出
  - 検査（Lint / TypeCheck / Standards）
  - 計測・集計（性能、ノード・エッジ数、ファイルサイズ）
  - 事実セクションの記録
- **AI Agent（人間 / LLM）の責務**:
  - 設計判断
  - 実装
  - 障害・エラー原因の分析
  - レビュー判定（`BLOCKER` / `SHOULD FIX` / `DEFER`）
  - 次工程・方針の判断

---

## 2. 標準実行順序 (Execution Order: WIP -> Scope -> Phase Close)

開発時は変更スコープに対応する最小Gateを実行し、Full GateはPhase Close時に1回だけ実行する。

```mermaid
flowchart TD
  START["1. phase:start (Baseline + Start Artifacts)"]
  WORK["2. Implement / Refactor"]
  WIP["3. WIP Gate: npm run verify:fast (Colocated Unit + Standards)"]
  SCOPE["4. Scope Gate: npm run verify:scope -- <scope> (CLI/MCP/Docs/etc)"]
  CLOSE["5. Phase Close Gate ONCE: npm run verify:final (Full Check + Install)"]
  FINISH["6. phase:finish (Factual Report + Agent Review)"]

  START --> WORK --> WIP
  WIP -- "FAIL" --> WORK
  WIP -- "PASS" --> SCOPE
  SCOPE -- "FAIL" --> WORK
  SCOPE -- "PASS" --> CLOSE
  CLOSE -- "FAIL" --> WORK
  CLOSE -- "PASS" --> FINISH
```

### 2.1 ゲート分類と責務
1. **WIP Gate (`npm run verify:fast`)**:
   - 作業中の高速フィードバック（数秒〜数十秒）。
   - 変更ファイルのコード規約（`lint:standards:changed`）+ TypeScript型検査 + 近接単体テストのみ。Full repository tests は禁止。
2. **Scope Gate (`npm run verify:scope -- <scope>`)**:
   - 1つの機能/変更単位が終わった時に実行。変更種別に対応したテストのみ。
   - コードを対象とする scope（`cli` / `mcp` / `desktop` / `domain`）は、下の検査に加えて `lint`（エラーのみ）と `check-types` も実行する。
   - `verify:docs`: `cli:docs:check`
   - `verify:cli`: `cli:test`
   - `verify:mcp`: `mcp:test`
   - `verify:desktop`: `desktop:test`
   - `verify:scope -- package`: `cli:verify-install`
3. **Phase Close Gate (`npm run verify:final`)**:
   - Phase 完了時のみ、包括的検証（Full Check + Install Verification）を **1回だけ** 実行。
   - **禁止パターン**: `small edit -> full gate -> another edit -> full gate -> final gate -> phase finishでfull gate再実行`。


---

## 3. レビューゲート規約 (Review Gate)

AI エージェントが判断・分類する内容は、必ず以下の3段階で評価する:

1. **`BLOCKER` (進行阻止)**:
   - 型エラー、不変条件違反、テスト失敗、仕様欠落、規約違反。
   - **次工程への進行条件**: `BLOCKER = 0` であること。
2. **`SHOULD FIX` (推奨改善)**:
   - 後続フェーズに悪影響を及ぼす可能性があるが、現スコープの契約は満たしている軽微な負債や重複。
3. **`DEFER` (意図的見送り)**:
   - スコープ外の機能追加、将来フェーズ（Phase 7F 等）で扱うべき最適化、非ゴール事項。

---

## 4. 自動コミットの厳禁 (No Automatic Commit)

- **Harness は絶対に `git commit` を実行しない**。
- **AI エージェントも、ユーザーから明示的な指示がない限り勝手に `git commit` してはならない**。変更一覧と検証結果を報告し、ユーザーの確認を経てからコミットを行う。
- **例外**: Redmine の担当チケットの範囲内の変更は、`.agents/TEAM_ROLES.md` の権限に従ってコミットしてよい。変更一覧と検証結果はチケットに記録する。

---

## 5. 入出力規約 (Machine Output Contract)

- `--format json` 指定時: **標準出力（stdout）には純粋な JSON のみを1行出力する**。ログや診断メッセージを stdout に混入させてはならない。
- ログ・警告・プログレスメッセージは必ず **標準エラー出力（stderr）** に出力する。
- 自動化できない判断事項は、Harness が捏造せず `unresolved` または `manualReviewRequired` として出力する。

---

## 6. 失敗時のルール (Failure Rule)

- 品質ゲートや検証が失敗した場合、**エラーを黙殺（bypass）してはならない**。
- Harness は必ず非ゼロの終了コード（Exit Code 1 等）で終了し、失敗したコマンド・原因・未解決対象を明示する。
