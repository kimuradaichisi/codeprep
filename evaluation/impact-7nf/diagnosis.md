# Phase 7N-F — Impact Resolution Root Cause Diagnosis

**Target:** `packages/config/src/parse.ts::readConfig` (symbol)  
**Date:** 2026-10-11  
**Audited Baseline:** CodePrep v0.8.28 (commit `3717801`)  

---

## 1. 現行Graphの探索経路トレース

現行の `AnalyzeImpactUseCase.ts` における波及影響探索は、以下の 2 段階で構成されています：

```text
[Target: parse.ts::readConfig]
  │
  ├─ (1) Direct Dependents 走査: ripgrep(`\breadConfig\b`) + classifyLineRelation
  │     ├─ packages/get-release-plan/src/index.ts (imports @changesets/config) -> Direct Consumer (Score 80)
  │     ├─ packages/config/src/parse.test.ts (imports ./parse.ts) -> Direct Test (Score 93)
  │     ├─ packages/cli/src/commands/publish-plan/__tests__/getPublishPlan.test.ts -> Direct Test (Score 80)
  │     ├─ packages/cli/src/utils/read-config.ts (imports @changesets/config as originalReadConfig) -> Direct Consumer (Score 80)
  │     └─ packages/cli/src/commands/{add,version,...}/index.ts -> [REJECTED (null)]
  │
  └─ (2) Indirect Dependents 走査: validConsumers.slice(0, 3) の basename で ripgrep(`\b${base}\b`)
        ├─ 対象1: packages/get-release-plan/src/index.ts -> base = "index"
        │     └─ ripgrep(`\bindex\b`) がリポジトリ中の全 "index" に無差別ヒット！
        │           -> eslint.config.js, tsdown.config.ts, site/generate-og.ts, package.json など 10 件が混入 (Score 50)
        ├─ 対象2: packages/config/src/parse.test.ts -> base = "parse.test"
        └─ 対象3: packages/cli/src/commands/publish-plan/.../getPublishPlan.test.ts -> base = "getPublishPlan.test"
        (※ 4番目の read-config.ts は slice(0, 3) により間接展開対象から完全脱落)
```

---

## 2. 7 件の未検出 (False Negatives) の根本原因

CLI コマンド 7 件（`commands/add`, `version`, `status`, `publish-plan`, `publish`, `pack`, `git-tag`）が Candidate Pool から欠落した理由は、**2 つの障壁**によるものです：

### 障壁 A: Direct 判定時のモジュール指定子拒否 (`RelationClassifier.ts:154-155`)
CLI コマンド各ファイル（例: `packages/cli/src/commands/add/index.ts:13`）には以下のコードが存在します：
```typescript
import { readConfig } from "../../utils/read-config.ts";
```
1. ripgrep(`\breadConfig\b`) はこの行に正しくヒットする。
2. `matchSymbolImportRelation` で `isSymbolImported` は `true`（`readConfig` という名前）。
3. しかし `doesModuleTargetSymbol("../../utils/read-config.ts", ...)` は：
   - targetPath (`packages/config/src/parse.ts`) と不一致。
   - symbolChain (`packages/config/src/index.ts`) と不一致。
   - workspacePackages (`@changesets/config`) と不一致。
4. その結果、`null` が返され、**Direct 判定から完全に破棄**される。

### 障壁 B: Indirect 判定時の順序切り捨て (`AnalyzeImpactUseCase.ts:124`)
1. `packages/cli/src/utils/read-config.ts` は Direct Consumer（Score 80）として認識されている。
2. しかし間接展開の起点選択で `validConsumers.slice(0, 3)` とハードコードされており、
   `get-release-plan/src/index.ts`, `parse.test.ts`, `getPublishPlan.test.ts` の 3 件で上限に達する。
3. 4 番目の `read-config.ts` は**間接展開の試行すらされずにスキップ**される。

---

## 3. 9 件の誤検知 (False Positives) の根本原因

`eslint.config.js`, `tsdown.config.ts`, `site/scripts/generate-og.ts`, `packages/assemble-release-plan/package.json` 等が Score 50 で混入した理由：

1. Direct Consumer である `packages/get-release-plan/src/index.ts` のファイル名末尾から `base` を算出：
   `"packages/get-release-plan/src/index.ts".split('/').pop().replace(/\.[^.]+$/, '')` → **`"index"`**。
2. `base.length > 2` の条件を `"index"` (5 文字) が通過。
3. **`ripgrep.search(project, "\\bindex\\b", 0)` が実行される**。
4. プロジェクト全体のあらゆる設定ファイル（`eslint.config.js` の index ルール、`tsdown.config.ts` の entry point: `index.ts`、`package.json` の `"main": "dist/index.js"` など）が `"index"` という単語を含むため大量ヒット。
5. ファイルレベルの basename 単語検索という粗い仕組みが、無関係な設定ファイルを「間接影響」として誤認させた。

---

## 4. Gold-I パスの確証レベルと根拠

| パス | 確証レベル | 根拠コード位置 | 実コードの依存経路 |
|---|---|---|---|
| `packages/config/src/parse.test.ts` | **VERIFIED (Direct)** | `parse.test.ts:7, 24` | `import { readConfig } from "./parse.ts"; await readConfig(cwd)` |
| `packages/config/src/index.ts` | **VERIFIED (Re-export)** | `index.ts:1` | `export { readConfig, validateConfig } from "./parse.ts";` |
| `packages/cli/src/utils/read-config.ts` | **VERIFIED (Wrapper)** | `read-config.ts:2, 8, 33` | `import { readConfig as orig } from "@changesets/config"; return config;` |
| `packages/get-release-plan/src/index.ts` | **VERIFIED (Direct)** | `get-release-plan/src/index.ts:2, 15` | `import { readConfig } from "@changesets/config"; await readConfig(...)` |
| `packages/cli/src/commands/publish-plan/__tests__/getPublishPlan.test.ts` | **VERIFIED (Direct Test)** | `getPublishPlan.test.ts:1, 61` | `import { readConfig } from "@changesets/config"; await readConfig(cwd)` |
| `packages/cli/src/commands/add/index.ts` | **VERIFIED (Wrapper Consumer)** | `add/index.ts:13, 42, 47-48` | `import { readConfig } from "../../utils/read-config.ts"; config = await readConfig()` |
| `packages/cli/src/commands/version/index.ts` | **VERIFIED (Wrapper Consumer)** | `version/index.ts:17, 32` | `import { readConfig } from "../../utils/read-config.ts"; config = await readConfig()` |
| `packages/cli/src/commands/status/index.ts` | **VERIFIED (Wrapper Consumer)** | `status/index.ts:11, 28` | `import { readConfig } from "../../utils/read-config.ts"; config = await readConfig()` |
| `packages/cli/src/commands/publish-plan/index.ts` | **VERIFIED (Wrapper Consumer)** | `publish-plan/index.ts:5, 26` | `import { readConfig } from "../../utils/read-config.ts"; config = await readConfig()` |
| `packages/cli/src/commands/publish/index.ts` | **VERIFIED (Wrapper Consumer)** | `publish/index.ts:16, 149` | `import { readConfig } from "../../utils/read-config.ts"; config = await readConfig()` |
| `packages/cli/src/commands/pack/index.ts` | **VERIFIED (Wrapper Consumer)** | `pack/index.ts:11, 50` | `import { readConfig } from "../../utils/read-config.ts"; config = await readConfig()` |
| `packages/cli/src/commands/git-tag/index.ts` | **VERIFIED (Wrapper Consumer)** | `git-tag/index.ts:5, 19` | `import { readConfig } from "../../utils/read-config.ts"; config = await readConfig()` |

---

## 5. 修正方針の比較と決定

### 方針 A: 粗いファイル名検索の継続＋ブラックリスト除外
- `base === 'index'` を除外する等のアドホックなブラックリストを追加。
- **却下**: 規約で「ファイル名ブラックリストによる精度偽装は禁止」と明記。根本的な解決にならない。

### 方針 B: Symbol-Aware Bounded Impact Resolution (採用)
1. **普遍的ファイル名（Generic Basenames）のファイル単位展開を禁止**:
   `index`, `main`, `cli`, `config`, `types`, `utils` などのジェネリックなファイル名起点での、テキスト単語検索による無差別間接展開を禁止する。
2. **シンボルの同一性を保つ限定的ラッパー／チェーン解決 (Bounded Symbol Wrapper/Re-export Chain)**:
   - `SymbolChainResolver` の概念を Direct Consumer にも適用可能にする。
   - `packages/cli/src/utils/read-config.ts` のように、ターゲットシンボル `readConfig` をインポートし、同名シンボル `readConfig` を `export` しているファイル（ローカルラッパー / re-export / export alias）を「**Symbol Re-exporter / Wrapper**」として認識する。
   - これにより、`../../utils/read-config.ts` から `readConfig` をインポートしている CLI コマンド群が、シンボル同一性を保持したまま `indirect:symbol-consumer`（または `incoming:imports`）として決定論的にバインドされる。
3. **完全 Call Graph やプログラム全体データフローは作らない**:
   - 名前一致＋import文の解決（`import { X } from "..."`）という既存の `RelationClassifier` の決定論的正規表現パターンを 1 ホップ拡張する最小変更にとどめる。
