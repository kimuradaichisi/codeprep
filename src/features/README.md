# Features

このディレクトリには、CodePrep の各機能が Feature-first DDD (Domain-Driven Design) に基づいて配置されています。

## アーキテクチャ原則

各機能（Feature）は以下のディレクトリ構造を持ち、レイヤー間の依存関係を厳格に管理しています。

1. **domain/** (最内層):
   - ビジネスロジックとドメインモデル。
   - 他の層や外部ライブラリ（UI フレームワーク等）に依存してはいけません。
2. **application/**:
   - ユースケース。ドメインモデルを組み合わせて具体的な機能を実現します。
3. **infrastructure/**:
   - 外部依存の実装（ファイルシステム, Git, 外部コマンドなど）。
   - ドメイン層のインターフェースを実装します。
4. **__tests__/**:
   - その機能に関する単体テストおよび結合テスト。

## 各機能の概要

| 機能 | ディレクトリ | 役割 |
| :--- | :--- | :--- |
| **Repository Context** | `./repository-context` | 解析、候補探索、Context Pack の作成 |
| **Engine** | `./engine` | 依存の解決、骨組みの抽出、出力（Markdown/XML/JSON）の整形 |

## 依存関係の鉄則
- `domain` および `application` 層は、`infrastructure` 層に依存してはいけません。
- 外部の機能が必要な場合は、インターフェース（Port）を定義し、`infrastructure` で実装してください。
