# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [0.13.0] - 2027-01-02

### 利用者向けの要約
- **影響調査（`impact`、`inspect`、`related`）の見落としが減りました。** 複数行や別名の再エクスポート、`export *`（3 段まで）を通した参照、複数の変数をまとめた宣言、`$` を含む名前などに対応しました。`order` を指定すると `order$x` のような別の名前が混ざる問題も直しました。
- **Git で管理している `build` フォルダーのファイルも調べられます。** その分、`impact` が少し遅くなる場合があります。除外の設定に手で `build/` と書いていても、Git に登録済みのファイルは対象になります。`.gitignore` の対象なのに `git add -f` で登録したファイルは、シンボルの指定ではまだ見つからない場合があります（ファイルの指定なら調べられます）。
- **依頼文に `{` などの記号を含むコードがあっても、検索が失敗しなくなりました。** 依頼文の語は、書かれた文字のとおりに検索します。
- **自動で作るパックの案内文を直しました。** 必要なファイルがそろっている保証はないことを伝えます。
- **候補探索の確信度が変わる場合があります**（CLI、MCP、Desktop）。low から medium に変わる依頼では、おすすめの戦略が `standard` になり、パックの範囲が狭くなります。Desktop では下がる場合もあります。
- **Desktop で、Git で管理していないフォルダーを開いたときの不要な警告が出なくなりました。**

### 変更内容
- fix(harness): `verify:scope` に範囲名が渡らない場合（`npm run verify:scope -- --scope cli` を含む）は、docs の検査を代わりに実行せず、使える範囲名と書き方を表示して失敗するようにした（#131）。
- docs: Redmine の設定と運用の一式を、ほかのプロジェクトに移すための `REDMINE_SETUP_TEMPLATE.md` を加えた。製品の動作は変わらない。
- fix(cli,mcp): 自動で作る Context Pack の先頭の文が、足りないファイルがあっても「そのまま実装を始めてよい、追加の読み取りは不要」と案内していたのを直した（#126）。そろっている保証がないことを伝える文にした。候補、順位、確信度、JSON の項目は変わらない。
- fix(cli,mcp): 依頼文に `{` などの正規表現の記号を含むコードがあると、その語の文字列検索が失敗して候補探索から抜ける問題を直した（#125）。依頼文の語は、書かれた文字のとおりに検索する。`.` などを含む語は、任意の 1 文字には一致しなくなる。
- fix(cli,mcp): git で管理している `build` フォルダーのファイルを「存在しない」と答える問題を直した（#123）。追跡しているファイルは `impact`、`inspect`、`related`、候補探索、ファイル一覧の対象になる。追跡していないファイルと、git で管理していないフォルダーは、これまでどおり対象にしない。登録ファイル（`excludePatterns`）に手で `build/` と書いた場合も、既定の除外と区別できないため、追跡しているファイルは対象になる（`pkg/build/` のような指定は効く）。
- fix(cli,mcp): 読み込んだ名前を別の文で export しているファイル（`import { order } from './a';` と `export { order };`）を通すと、その先で使うファイルが `impact`、`inspect`、`related` に出ない問題を直した（#108）。名前を変えて出す場合（`export { order as total };`）も対象。
- fix(cli,mcp): 複数の行に分けた宣言の 2 つ目以降の変数（`export const other = 2,` の次の行の `total = 1;`）が、`impact`、`inspect`、`related` で `TARGET_NOT_FOUND` になる問題を直した（#102）。ほかに宣言が見つからない場合にだけ、TypeScript と JavaScript のファイルを構文として読む。
- chore(harness): `verify:final` の結果ファイル（`final-verify.json`）に、テストのファイル数、成功、失敗、スキップの件数を `testCounts` として残すようにした（#115）。件数が取れない場合は `null`。合否の判定と実行するテストは変わらない。
- fix(cli,mcp): `export * from` のまとめ役を通して読み込むファイルが、`impact`、`inspect`、`related` に出ない問題を直した（#96）。3 段まで。まとめ役が同じ名前を自分で export している場合と、`zod/v3` のようなパッケージの別の入口は、参照元にしない。
- fix(cli,mcp): 1 つの文で宣言した 2 つ目以降の変数（`const a = 1, total = 2;` の `total`）が、`impact`、`inspect`、`related` で `TARGET_NOT_FOUND` になる問題を直した（#101）。1 行に書いた `const`、`let`、`var` が対象。今見つかる宣言がある場合は、今までと同じものを選ぶ。
- docs: CLI の導入手順から、実際と違う配布ファイルの大きさ（約 2.3MB）の記述をなくした（#94）。
- fix(cli,mcp): 候補探索が、製品のどこからも作られない `<workspace>/.codeprep` の索引を読むのをやめた（#92）。古い索引が残った workspace でも、CLI、MCP、Desktop の結果が同じになる。`status` の索引の表示は変わらない。
- fix(desktop): Git で管理していないフォルダーで、テキスト検索やファイルの探索のたびに「Git metadata could not be read.」と出る問題を直した（#86）。Git で管理しているフォルダーで読めない場合は、これまでどおり出る。
- fix(cli,mcp): `impact`、`inspect`、`related` が、複数行の再エクスポート、別名の再エクスポート、ファイルの後ろのほうで参照しているファイルを見落とす問題を直した（#87、#88）。TypeScript と JavaScript のファイルは、import / export の文を解析器で読む（1 MB を超えるファイルは、これまでの判定のまま）。
- fix(cli,mcp): `impact`、`inspect`、`related` で `order` を指定すると、`order$x` や `$order` という別の名前の宣言が対象になったり、参照元に混ざったりする問題を直した（#98）。JavaScript と TypeScript 以外のファイルの参照の判定は変わらない。
- docs(agents): 全テストを実行する時期を、チケットごとからマイルストーンの終了時とリリースの前に変えた（`.agents/TEAM_ROLES.md` の 5 章）。チケットごとには、変更に関係するテストと検査を行う。製品の動作は変わらない。
- fix(cli,mcp): 宣言があるのに `impact`、`inspect`、`related` が `TARGET_NOT_FOUND` で失敗する問題を直した（#95）。宣言の直前のコメントに同じ名前がある場合、名前に `$` を含む場合、`namespace` の宣言の場合に起きていた。`$` を含む名前は、参照元も出るようになる。
- test: 全体のテストがときどき時間切れで失敗するのを減らすため、同時に動かす数を最大 6 にした（#93）。製品の動きは変わらない。
- docs(agents): チケットごとの作業時間を Redmine に記録する決まりを `.agents/TEAM_ROLES.md` に加えた。製品の動作は変わらない。
- feat(discovery): 正しい候補があるのに確信度が low になることを減らした（#81）。1 位と 2 位以下の点差が小さくても、1 位が全文検索と点数の両方の上位 10 件にあれば、それだけでは low にしない。**low から medium に変わる依頼では、おすすめの戦略が `expanded` から `standard` になり、Context Pack の範囲が狭くなる。** 候補、順位、high の判定は変わらない。
- fix(desktop): 同じ依頼でも、Desktop の候補探索だけ確信度が CLI と MCP より高く出ることがある問題を直した（#80）。3 つとも、確信度の根拠に使う推薦を Git co-change だけにした。Desktop の候補の根拠（Structural Evidence）から、近いフォルダーと Markdown のリンクがなくなり、Support の点、確信度、おすすめの戦略が下がる場合がある。候補と順番は変わらない。

## [0.12.0] - 2026-12-31

### 利用者向けの要約
- **VSCode 拡張の提供を終えました。** 提供するのは CLI、MCP、Desktop です。拡張を含む最後の版は v0.11.0 です。
- **CLI のパッケージ名が `codeprep` に変わりました。** 以前の版を入れている場合は、先に `npm uninstall -g codeprep-vscode` を実行してください。
- **必要なファイルが上位に出やすくなりました**（CLI、MCP、Desktop の候補探索）。候補の並びと `confidence` が、以前の版と変わります。順位は `rank` を使ってください。
- **一緒に変更された文書の推薦（Git co-change）が働くようになりました。** これまで実際の Git では常に 0 件でした。候補の根拠と順位、CLI と MCP の `impact` の結果、Desktop の「Git co-change」が変わります。
- **`context prepare` の出力が小さくなりました**（CLI と MCP）。候補ごとの `evidence` は最大 5 件です。省いた場合は、`RESULTS_TRUNCATED` の警告で知らせます。
- **大きなデータファイルがあっても、候補探索が数分かかったり異常終了したりしなくなりました**（CLI、MCP、Desktop）。`impact`、`inspect`、`related`、Desktop のテキスト検索が大量のメモリを使う問題も直しました。これらは 1 ファイルあたり先頭の一致 1,000 行だけを調べ、超えた分を省いた場合は `SEARCH_LINES_TRUNCATED` の警告で知らせます。
- **日本語で依頼するときは、英語の検索語を 3〜8 語添えると、候補が見つかりやすくなります。** 書き方は、ヘルプと利用ガイドにあります。

### 変更内容
- chore!: VSCode 拡張を提供対象から外し、コード、テスト、設定、拡張だけが使う依存を削除した（#70）。提供するのは CLI、MCP、Desktop。拡張にだけあった、AI の回答をパッチとして確認して適用する機能（スマートパッチ、一括適用、省略の補完）と、その前後の Git の準備はなくなる。拡張を含む最後の版は v0.11.0 で、`git checkout v0.11.0` で取り出せる。
- chore!: CLI のパッケージ名を `codeprep-vscode` から `codeprep` に変えた（#70）。以前の版を入れている場合は、同じ `codeprep` コマンドが重なるため、先に `npm uninstall -g codeprep-vscode` を実行してから、新しい tarball をインストールする。
- fix(cli,mcp): テキスト検索で除外する名前を、共通の一覧にそろえた（#70）。`dist`、`out`、`node_modules`、`.codeprep`、`codeprep-output` という名前の「ファイル」が検索に出るようになる。同じ名前のフォルダーは、これまでどおり除外する。
- fix(desktop): commit のないリポジトリでも、「Git diff」に変更ファイルが出るようにした（#73）。変更と履歴の一方が読めないときも、読めたほうは使う。下位フォルダーを開いた場合の最近の変更は、開いたフォルダーからのパスになる。
- fix(desktop): 下位フォルダーを開いた場合の「Git commit」と、一緒に変更した文書の推薦が、開いたフォルダーからのパスを返すようにした（#74）。外のファイルは出さない。注釈付きタグを指定しても、タグの説明文が候補に混ざらない。
- fix(analysis): 一緒に変更された文書の推薦（Git co-change）が、実際の Git では常に 0 件だった問題を直した（#77）。Desktop の「Git co-change」、候補の根拠、CLI と MCP の `impact` の結果と、候補の点数や順位が変わる。
- fix(desktop): 「Git commit」に注釈付きタグを指定すると、タグの説明がファイル名として候補に出る問題を直した（#78）。範囲の指定（`A..B`）は、これまでどおり使える。
- chore(harness): `lint:standards` と `verify:docs` が、Git で管理しているファイルに残った衝突の印を検出して失敗するようにした（#72）。
- feat(discovery): 候補探索の順位を改善した（#43）。全文検索（BM25）の順位を合わせ、依頼文が求めていないコード以外のファイル（文書、テスト、設定など）の順位を下げ、`the`、`not` などの意味を持たない英単語を検索しない。**候補の並びと `confidence` が変わる。** 順位は `rank` を使うこと（`relevanceScore` の順とは一致しないことがある）。全ファイルを読むため、探索の時間が延びる。
- fix(cli,mcp,desktop): 検索の語に一致する行が多いファイル（大きな CSV など）があると、候補探索が数十秒から数分かかり、異常終了することがあった問題を直した（#79）。候補探索では、一致した行を集めずにファイル名だけを調べる。候補と順番は変わらない。
- fix(cli,mcp,desktop): 一致する行が多いファイルがあると、`impact`、`inspect`、`related`、Desktop のテキスト検索が大量のメモリを使う問題を直した（#83）。1 ファイルあたり先頭の一致 1,000 行だけを調べ、省いた場合は `SEARCH_LINES_TRUNCATED` の警告を出す。一致が 1,000 行以下なら結果は変わらない。Desktop のテキスト検索は、この警告を含む検索の警告（ripgrep がない場合など）を画面に表示する。
- docs(cli,mcp): `task` の後ろに英語の検索語を 3〜8 語添えるよう、CLI の `context prepare --task` のヘルプ、MCP の `codeprep_prepare_context` と `codeprep_discover_entry_points` の説明、利用ガイドで案内する（#82）。入力項目と結果は変わらない。
- fix(cli,mcp): 再エクスポートの行の直前に名前を含む行（コメントなど）があると、`impact` と `inspect` がその再エクスポートと、その先で使うファイルを見落とす問題を直した（#85）。
- perf(cli,mcp,desktop): 候補探索を速くした（#46）。探し方と検索語ごとの検索を同時に実行し、CLI の `context prepare` と MCP の対応するツールは、git の除外の判定と履歴を 1 回の依頼で 1 度だけ読む。候補、順位、出力は変わらない。
- feat(cli,mcp): `context prepare` と `codeprep_prepare_context` の出力を小さくした（#46）。候補ごとの `evidence` は最大 5 件になり、省いた場合は `RESULTS_TRUNCATED` の警告を 1 件出す。**6 件以上の根拠を使っている利用者は、`related` / `inspect` で調べる必要がある。** 候補、順位、確信度、Context Pack、`codeprep_discover_entry_points`、Desktop は変わらない。

## [0.11.0] - 2026-12-30

### 利用者向けの要約
- **`impact` がクラスのメソッドを指定できるようになりました**（CLI と MCP の `ClassName.methodName`）。シンボル指定では、調べた範囲が他のファイルからの直接の参照に限られることを `warnings`（`ANALYSIS_SCOPE_LIMITED`）で知らせます。
- **依存先が実在のファイルになります**（Desktop の出力、VSCode 拡張の「依存関係の自動含め」、候補探索、`context prepare` の `evidence`）。拡張子のない指定や `index`、`.js` 指定の TypeScript が入るようになり、解析対象の外を指す指定から同名の別のファイルは入りません。依存の点数と候補の順位が変わる場合があります。
- **Desktop の Pack mode から「Diff only」がなくなりました。** 差分だけを出力する処理はなく、ファイル全文が出力されていました。保存済みの設定は `full` になります。
- **Desktop の起動時に、Settings の既定値が入ります。** Tokens 欄（未保存なら 40000。これまでは 50000）、出力形式、Pack mode が対象です。Settings の保存では、変えた項目だけが反映されます。
- **Desktop で、トークン上限が空、0、負の値のときは、理由を表示します。** その間は、Settings の保存、Generate output、Build Context Pack を押せません。これまでは原因の分からないエラーになりました。
- **`.env` や鍵のファイル（`*.pem`、`*.key` など）が、一覧、候補、検索、出力に入らなくなりました**（Desktop、CLI、MCP）。これまでは、Git のリポジトリで `.gitignore` に書いていないと入っていました。Git に登録済みでも外します。CLI と MCP では、名指ししても中身を出さず、除外されていることを示すエラーになります。対象は `.env` と `.env.` で始まるすべてのファイル、`*.pem`、`*.key`、`*.p12`、`*.pfx`、`*.jks`、`*.keystore`、`id_rsa`、`id_ecdsa`、`id_ed25519` です。見本の `.env.example`、`.env.sample`、`.env.template` は、これまでどおり出ます。大文字と小文字は区別しません。ほかの名前は、`.gitignore` に書いてください。
- **Desktop の「Git diff」が、日本語や空白を含む名前、新しいフォルダーの中のファイル、リポジトリの下位フォルダーを正しく扱うようになりました。**
- **VSCode 拡張は、今後の開発の対象から外します。** 今後は Desktop、CLI、MCP に絞ります。この版には、`.gitignore` の対象が出力に入る問題などの修正を含みます。

### 変更内容
- fix(desktop): Pack mode の「Diff only」を外した（#19）。差分だけを出力する処理はなく、ファイル全文が出力されていた。保存済みの設定が `diffOnly` の場合は `full` に戻る。`Selected N changed files` の通知は、選択の変更や次の検索の後に残らないようにした。
- fix(desktop): トークン表示を実際の値に合わせた（#23）。起動時の Tokens 欄に Settings の既定値（未保存なら 40000。これまでは 50000）を入れる。Task Context で作ったパックの Candidates にファイルサイズを付け、合計に含める。Settings の保存では、既定トークン上限を変えた場合だけ Tokens 欄に反映する。
- docs(agents): 開発チームの役割分担（オーナー、claude-pm、claude-dev、claude-qa）を定めた。必ず守る規則を `AGENTS.md` の 8 章に、責任・権限・チケットの流れを `.agents/TEAM_ROLES.md` に書いた。担当チケットの範囲内のコミットを、自動コミット禁止の例外とした。製品の動作は変わらない。
- docs(agents): 不具合や指摘の再発防止の進め方と、Redmine の使い方を `.agents/TEAM_ROLES.md` に加えた。製品の動作は変わらない。
- feat(analysis): `impact` のシンボル指定で、調べた範囲が他のファイルからの直接の参照に限られることを `warnings`（`ANALYSIS_SCOPE_LIMITED`）で知らせるようにした。`ClassName.methodName` でメソッドを指定できるようにした（CLI と MCP。`inspect` / `related` は変えていない）（#42）。
- fix(cli,mcp): 同名のシンボルが複数ある（`AMBIGUOUS_SYMBOL`）とき、CLI と MCP のエラーに候補のパスを出すようにした（`inspect` / `related` / `impact`）。あわせて、`impact` のメソッド指定が、メソッド内の呼び出しや `if (` を宣言と判定する不具合を直した（#42）。
- test(security): 環境変数 `NoDefaultCurrentDirectoryInExePath` があると `PlantedExecutable.test.ts` が失敗する問題を直した。テストの中ではこの変数を外す（#54）。
- chore(harness): コードを対象とする `verify:scope`（`cli` / `mcp` / `desktop` / `domain`）で、lint と型検査も実行し、失敗した検査の名前を出すようにした（#53）。
- fix(analysis): Desktop の出力と VSCode 拡張の「依存関係の自動含め」、候補探索、`context prepare` の `evidence` でも、依存先を実在のファイルに解決するようにした（#20）。拡張子のない指定や `index`、`.js` 指定の TypeScript を取り込み、解析対象の外を指す指定から同名の無関係なファイルを取り込まない。`evidence` の `relatedPath` は実在のファイルだけになるため、依存の点数と候補の順位が変わる場合がある。
- fix(analysis): `inspect` / `related` / `impact` のシンボル指定で、`abstract class` の宣言が見つからない問題を直した（#51）。
- fix(analysis): `impact` のメソッド指定が、1 行で書いたクラスの後ろにある呼び出しをメソッドと認める問題を直した（#55）。
- fix(desktop): Settings で既定トークン上限を空、0、負の値にすると、理由を表示して保存できないようにした（#49）。以前は上限が 0 になり、出力を生成できなかった。
- fix(desktop): Settings の保存では、既定値を変えた項目だけを出力形式と Pack mode の欄に反映するようにした。保存済みの既定値は起動時にも反映する（復元した出力形式がある場合はそちらを使う）（#45）。
- fix(desktop): 貼り付けからの選択、テストの追加、関連ファイルの追加、選択セットの読み込みの通知を、選択を変えた後に残さないようにした（#50）。
- fix(build): `cli:verify-install` が、検証の前に CLI を現在のソースからビルドし、tarball を一時フォルダーに作るようにした（#56）。以前は未ビルドだと失敗し、古いビルドがあるとそれを検証して合格し、失敗すると `.tgz` が残った。
- docs(agents): チケットの説明欄に書く項目（概要、原因、直し方の方針、受入条件、確認方法など）を `.agents/TEAM_ROLES.md` に定めた。
- chore(harness): `verify:scope` でテストが失敗したとき、失敗したテストの名前と理由を表示するようにした。省略した場合はそのことも表示する。`verify:final` では、同じ内容を結果の JSON に残す（#57）。
- fix(desktop): Tokens 欄が空、0、負の値のときは、理由を表示して Generate output と Build Context Pack を押せないようにした（#59）。以前は原因の分からないエラーで失敗した。
- docs(contract): `impact` のメソッド指定で見つからない書き方に、開き括弧を次の行に書くクラスと、クラスの途中に宣言と同じ字下げの閉じ括弧があるクラスを加えた（#58）。
- chore(harness): `verify:final` が失敗したとき、失敗した検査の内容を画面にも表示するようにした（#60）。
- fix(vscode): `.gitignore` にファイル名、パス、`/` 始まりで書いたファイルが除外されず、出力に入る問題を直した（#62）。判定は Desktop、CLI と同じく Git に問い合わせる。Git を使わない場合の判定では、途中に `/` がある行を下位のフォルダーに当てはめないようにした（CLI、Desktop も同じ）。
- fix(vscode): 「grep で選択」と「Git の変更ファイルを選択」が、`.env` や `.gitignore` の対象など、除外されるはずのファイルも選ぶ問題を直した（#64）。Select All と同じファイルだけを選ぶ。
- fix(analysis): 除外の判定を 1 つにまとめた（#67）。索引と SmartPatch も同じ判定になり、SmartPatch の差分に `.env` の中身が出る問題を直した。リポジトリの下位フォルダーを開いた場合も、親と下位の `.gitignore` が効く。
- fix(desktop): 「Git diff」で、空白や日本語を含む名前、未登録のフォルダーの中のファイル、リポジトリの下位フォルダーを正しく扱えるようにした（#68）。
- fix(vscode): ツリー表示の除外を、ファイル一覧（Select All）と同じ判定にした（#63）。`.gitignore` に `src/lit.ts` と書くと `src` という名前のフォルダーがすべて隠れるおそれがあった。`.env` などの既定の除外だけに当たるファイルは、これまでどおり表示する。
- fix(analysis): Git のリポジトリで、`.env` や `*.pem`、`*.key` などの既定の除外が、Desktop、CLI、MCP の一覧、候補、テキスト検索に効いていなかった問題を直した（#66）。「Git diff」「Git commit」、変更ファイルの一覧など、Git の履歴や状態から集めるファイルにも同じ除外が効く。Git でないフォルダーの検索と候補にも `.gitignore` の対象を出さない。`.env` や鍵のファイルは、CLI と MCP で名指ししても中身を出さず、除外されていることを示すエラーになる。
- fix(security): `.env.staging`、`.env.production.local` など `.env.` で始まるすべてのファイルと、`id_ecdsa`、`*.jks`、`*.keystore` も除外するようにした（#71）。見本の `.env.example`、`.env.sample`、`.env.template` はこれまでどおり出す。

## [0.10.0] - 2026-12-29

### 利用者向けの要約
- **Context Pack のトークン上限が守られるようになり、上限を超える場合はファイルが外れます**（`context pack` / `context prepare --pack`、MCP の `codeprep_build_context_pack` / `codeprep_prepare_context`、Desktop）。これまでは超えても全ファイルを出力していました。既定の上限（CLI と MCP は 40000、Desktop の Tokens 欄は 50000）でも、大きいパックではファイルが外れます。全部必要な場合は、上限を上げてください。
- **`manifest.budget.bytes` と `estimatedTokens` の値が変わります。** 実際のパック本文の大きさになるため、多くの場合これまでより大きくなります。
- **Context Pack に依存先の本文が入るようになりました。** これまでは、拡張子のない実在しないパス（`src/order/RefundService` など）が一覧に載るだけで、本文は入っていませんでした。`inspect` / `related` と Desktop の関連ファイル追加の依存先も、実在のファイルになります。本文が増えるため、パックは大きくなります。上限を超える場合は、依存先より先にリポジトリのルールやテストが外れます。
- **`inspect` / `related` / `impact` が、上限で結果を切ったことを `warnings` で知らせるようになりました。** あわせて、残る候補が変わります。点数が同じ場合は調べたファイルに近いものを優先し、`related` は依存先と参照元の両方を返します（`--limit 1` を除く）。

### 変更内容
- fix(context-pack,analysis): 依存先が拡張子のないパスのまま扱われ、Context Pack に本文が入らない問題を修正した（#18）。相対パスの import を、リポジトリのファイル一覧にある実在のファイルに解決する（拡張子の補完、`index` ファイル、`.js` などの指定から `.ts` など）。パックと `inspect` / `related`（対応する MCP ツールと Desktop の関連ファイル追加を含む）で同じ処理を使う。解決できない指定と解析対象の外を指す指定は、一覧に載せない（外を指す指定は、これまで `../` を除いたパスになっていた）。依存先の件数の上限は、重複と起点を除いた後に適用する。`related` では、依存先と参照元の両方である同じファイルが 1 件にまとまる（複数の関係がある候補への既存の加点がつく）。**トークン上限を超える場合に外す順が変わる**: 依存先は起点の次に残し、ほかの役割どうしの順は変えない。出力の項目と `schemaVersion`、点数の規則、上限の値は変えていない。`context prepare` の候補の `evidence` のパス、Desktop の出力の「依存関係の自動含め」、VSCode 拡張の依存関係の取り込みは変えていない。詳細は Structured Result Contract の 9.3。
- fix(analysis): 参照元が多いと、`inspect` / `related` / `impact`（対応する MCP ツールと Desktop の関連ファイル追加を含む）から重要な関係が落ち、落ちたことも分からない問題を修正した（#16）。上限（参照元 30 件、候補の件数、`impact` の共変更と間接的な依存）で切った場合は、`warnings` に `RESULTS_TRUNCATED` として見つかった件数と返した件数を示す（確定できない件数は `at least N`）。出力の項目と `schemaVersion`、点数、上限の値は変えていない。**残る候補はこれまでと異なる**: 点数が同じ場合は、パス順ではなく解析対象と共通するディレクトリが深いものを優先する。`related` は `limit` を依存先と参照元に分け、空いた枠はもう片方が使う。`impact` の間接的な依存の 10 件は、ファイル単位で数え、近いものを残す。Desktop の関連ファイル追加には警告を表示しない。詳細は Structured Result Contract の 8.4。
- fix(context-pack): トークン数の推定が実際と合わず、上限も守られない問題を修正した。これまで CLI と MCP は全ファイルを 100 バイトとして数えていた。推定は、出力するパック本文の UTF-8 バイト数 / 4 に変えた。上限を超える場合は、優先度（役割、スコア、パス順。依存先は起点の次）の低いファイルからファイル単位で外し、`manifest.omittedEntries`（新しい任意の項目）と本文の末尾に一覧を出す。指定した起点は外さず、起点だけで超える場合は `withinLimit: false` と `## Token Limit Exceeded` で示す。`manifest.entries` と `metrics.candidateCount`、Desktop のファイル数と ZIP の対象は、残ったファイルになる。`schemaVersion` は変えていない。処理は `BuildTaskContextUseCase` にまとめ、各入口で共有する。

## [0.9.0] - 2026-12-28

### 利用者向けの要約
- **安全性の修正があるため、更新を勧めます。** 解析対象に置かれた実行ファイルが起動する問題（Windows、#9）、解析対象の Git 設定に書かれたコマンドが実行される問題（#13）、Desktop のコミット指定が Git のオプションとして解釈される問題（#15）を修正しました。
- **これまで受け付けていた指定の一部は、エラーになります（破壊的変更、#8、#12）。** CLI は、未知のコマンド・オプション、不正な値、タスクの指定なしが終了コード 2、利用できないワークスペースが終了コード 5 です。MCP は、各ツールの `inputSchema` にない指定や不正な値が `isError` になります。代わりの方法は次のとおりです。
  - `codeprep "<タスク>"` → `codeprep --task "<タスク>"` または `codeprep context prepare --task "<タスク>"`
  - `context prepare` の `--intent`（MCP の `intent`） → タスク文に書く
  - `context prepare` の `--scope` / `--scope-target`（MCP の `scope`） → タスク文に書くか、`--file`（MCP の `explicitPaths`）で指定する
  - `context prepare` の `--symbol`（MCP の `file` 以外の `anchors`） → タスク文に書くか、`inspect <name> --type symbol` を使う
  - `context prepare` の `--strategy`（MCP の `strategy`） → 自動で決まる。明示する場合は `context pack --strategy`（MCP は `codeprep_build_context_pack` の `strategy`）
  - `context pack --strategy auto` → 省略する（既定は `standard`）
  - `inspect` / `related` / `impact` の `--format text` → `--format` を省略する（JSON のみ）
  - `related` の `--depth`（MCP の `depth`）、MCP の `codeprep_inspect` の `limit` → 省略する（代わりの指定はない）
- **必要な環境**: Node.js 22 以上。`rg`（ripgrep）と `git` が PATH にあること（解析対象の中にある実行ファイルは使いません）。`status` / `diff`（Desktop の変更ファイル）と VSCode 拡張の Git 操作には Git 2.31 以上、コミット指定には Git 2.24 以上が必要です。解析対象の中の `docgraph` を使っていた場合は、`CODEPREP_DOCGRAPH_PATH` に絶対パスを指定してください。
- **結果が変わる点**: Windows では、同じファイルの重複した候補が 1 つにまとまり、候補の順位、確信度、`decision`、推奨される pack の戦略が変わることがあります（#6）。`inspect` / `related` / `impact` は同じ入力で同じ結果を返すようになり、参照元が 30 件を超える場合は、残る参照元がこれまでと異なることがあります（#10）。

### 変更内容
- **セキュリティ修正** fix(security): Desktop で入力したコミット指定が `-` で始まる場合に、`git show` のオプションとして解釈される問題を修正した（#15）。`--output=<パス>` を指定するとファイルが書き出されていた。コミット指定の前に `--end-of-options` を置き、`-` で始まる値は空の結果と警告（`gitFailure`）になる。`HEAD`、ブランチ名、タグ、ハッシュ、`HEAD~1`、`A..B` の結果は変わらない。コミット指定の読み取りには Git 2.24 以上が必要になる。
- fix(mcp): MCP サーバーが `initialize` で返すバージョンが `0.8.8` のままになっていた問題を修正した（#14、v0.8.28 も該当）。製品のバージョンの定義を `src/shared/version.ts` の 1 か所にまとめて CLI と MCP で共有し、`package.json` との一致を単体テストで検査する。CLI の `--version` の出力は変わらない。
- fix(analysis): `inspect` / `related` / `impact`（対応する MCP ツールと Desktop の関連ファイル追加を含む）の結果が、同じ入力でも実行ごとに変わる問題を修正した（#10）。ripgrep の結果をパスのコードポイント順に並べてから解析する。参照元が 30 件を超える場合は、見つかった順の先頭 30 件ではなく、関係の点数が高い順（同点はパス順）の 30 件を残す。**残る参照元はこれまでと異なることがある**（呼び出しや import が、言及だけの文書より優先される）。`impact` の間接的な依存は、この順の上位の利用元から探す。同じシンボル名の宣言が複数ある場合のエラーの候補一覧、再エクスポートをたどる順序も一定になる。点数、件数の上限、出力の項目と並べ方は変えていない。
- fix(search): Windows で同じファイルが候補に重複して返る問題を修正した（#6）。ripgrep が返す `\` 区切りのパスを、Windows では `/` にそろえる（POSIX では `\` はファイル名の一部なので変えない）。`context prepare` / `context pack`、`codeprep_discover_entry_points`、Desktop の解析では、同じファイルの根拠が 1 つの候補にまとまり、候補のパスは `/` 区切りになる。**Windows では候補の順位、確信度、`decision`、推奨される pack の戦略が変わることがある。**
- **セキュリティ修正** fix(security): 解析対象の Git 設定（`.git/config` とその include 先、worktree とサブモジュールの設定を含む）に書かれたコマンドが、解析中に実行される問題を修正した（#13、v0.8.28 も該当）。CLI / MCP / Desktop / VSCode 拡張の Git 起動はすべて同じ安全設定を通り、`core.fsmonitor`、フック、署名の検証、外部 diff、textconv を無効にする。`filter` は解析対象の設定で定義されたものだけを無効にし（利用者の設定に同名の filter があればその値を使う）、Git LFS など利用者自身の filter はこれまでどおり使う。解析対象のファイルは変更せず、読み取りで index を書き換えることもなくなった。**利用者への影響あり**: `status` / `diff`（Desktop の変更ファイル）と VSCode 拡張の Git 操作には Git 2.31 以上が必要で、それより古い場合は実行しない。ファイル一覧（`ls-files`）と履歴（`log` / `show`）は、安全設定を引数で渡して古い Git でも取得する。解析対象の設定だけで定義した filter（git-crypt など）は適用されないため、該当ファイルが変更ありと表示されることがある。VSCode 拡張の Git diff には textconv と外部 diff が反映されない。partial clone の欠けたオブジェクトは、解析対象の設定が clone が作る項目（`remote` の URL と `fetch`、`branch` の追跡先、submodule など）と開発ツールが書く一部の項目（VS Code、GitHub CLI、`core.hooksPath`）だけで、接続先が https / http / ssh / git の場合に限って取得する。それ以外の項目（`http.proxy` など）が 1 つでもあると取得せず、該当する履歴は読めない。
- **破壊的変更（利用者への影響あり）** fix(mcp): MCP ツールが無効な入力を受け付けないようにした（#12）。各ツールの `inputSchema` にない項目（入れ子を含む。`budget.tokenLimit` など）、型の不一致、選択肢の範囲外、必須項目の欠落、空白だけの文字列は `isError` になる。範囲外や整数でない数値は、丸めずにエラーにする。`goal` と `task` の同時指定、`targetType` が `symbol` でないときの `file` もエラーにする。効果がなかった `codeprep_inspect` の `limit` は廃止した。`codeprep_discover_entry_points` の確信度と `suggestedPackStrategy` は、`maxCandidates` を下げても変わらない。MCP サーバーは、`--workspace` の値の欠落や未知の引数があると終了コード 2 で終了する。
- **セキュリティ修正** fix(security): Windows で、解析対象のフォルダーに置かれた実行ファイル（`rg.exe` / `git.exe` など）が、システムのコマンドの代わりに実行される問題を修正した（#9、v0.8.28 も該当）。`rg` と `git` は PATH の絶対パスの項目から探し、解析対象の中にある実行ファイルは使わない。Windows で起動するのは `.exe` / `.com` のみ。VSCode 拡張の Git 操作は、シェルを使わない起動に変更した。**利用者への影響あり**: `docgraph` も解析対象の中（`.docgraph/bin/` など）からは起動しない。リポジトリ内の docgraph を使っていた場合は、環境変数 `CODEPREP_DOCGRAPH_PATH` に絶対パスを指定する（相対パスを指定した場合は警告を出し、docgraph を使わない）。指定がなければ PATH 上の `docgraph` を使う。
- **破壊的変更（利用者への影響あり）** fix(cli,mcp): 無効な入力や効かない指定を受け付けないようにした（#8）。未知のコマンド・オプション、不正な値、タスクの指定なしは終了コード 2、利用できないワークスペースは終了コード 5 で、コマンドもオプションもない `codeprep "<タスク>"` は使えなくなった。`context prepare` の `--intent` / `--scope` / `--scope-target` / `--symbol` / `--strategy`（MCP の `intent` / `scope` / `strategy` / `file` 以外の `anchors`）、`context pack --strategy auto`、`inspect` / `related` / `impact` の `--format text`、`related` の `--depth`（MCP の `codeprep_related` の `depth`。結果の `depth` は常に 1）を廃止した。候補数の上限を下げても、確信度と `decision` は変わらない。`--file`（MCP の `anchors` / `explicitPaths`）、`--max-files`（MCP の `budget.maxFiles`）、`--max-tokens` は結果に反映するようにした。
- fix(search): ripgrep がないために不完全になった結果を判別できるようにした（#7）。`context prepare` / `inspect` / `related` / `impact` と対応する MCP ツール、`codeprep_discover_entry_points` が `warnings`（`RIPGREP_UNAVAILABLE` / `RIPGREP_FAILED`）を返す。`rg` がない場合は確信度を `low`（10）に固定し、シンボル指定は `TARGET_NOT_FOUND` ではなく `SEARCH_UNAVAILABLE`（終了コード 1）を返す。`status` に `textSearch` を追加した。
- docs(contract): README・構造化結果契約・CLI エージェント契約・インストールガイドを v0.8.28 の実装に合わせ、ripgrep の前提と未導入時の影響を明記した。未使用の終了コード定義 3（`KNOWLEDGE_MISSING`）と 4（`KNOWLEDGE_STALE`）を削除して欠番とし、CHANGELOG の v0.8.28 収録分を `[0.8.28]` に移した。
- ci(release): リリースのパッケージ作成前に、版を固定した ripgrep の導入と `npm run check` を実行し、失敗した場合は公開に進まないようにした。あわせて、品質ゲートを妨げるテストを修正（開発機や OS のパスへの依存、mtime に依存する不安定さ、外部リポジトリが無い場合の扱いを skip 表示に変更）。
- test(evaluation): 候補探索の品質を測定する `npm run eval:entry-points` を追加（`context prepare` と同じ組み立てで Top1 / Hit@5 / Recall@10 / MRR と問題ごとの順位を出力、Ollama 不要）。再編で移動した正解データの参照パス 7 件を更新し、参照切れと指標計算を検査するテストを追加。

## [0.8.28] - 2026-12-22
- **破壊的変更（利用者への影響あり）**: `knowledge` コマンドと `--strategy knowledge` を撤去した。`--strategy knowledge` は `context prepare` ではエラー（終了コード 1）になり、`context pack` では `standard` として扱われる。`codeprep knowledge status` はエラーにならず、`context prepare` のタスク記述として扱われる。
- refactor(desktop): Desktop Main の DI 統一・グローバル状態排除および Renderer Hooks の責務分割（Phase 4）。
  - **Composition Root 新設**: `apps/desktop/DesktopComposition.ts` を新設し、共通インフラクライアント・ポート生成（`createDesktopMainServices`）とセッション状態（`createDesktopSessionState`）を集約。`DesktopAnalysisHandlers`, `TaskContextHandler`, `TaskContextPackLoader`, `EntryPointDiscoveryHandler`, `TaskContextStrategyResolver`, `DesktopHandlers` へ DI 統一。
  - **グローバル状態排除**: `DesktopHandlers.ts` のモジュールグローバル可変状態（`lastChosenPath`, `activeScanController`, `currentScannedCount`）を `DesktopSessionState` へカプセル化。
  - **Renderer Hooks 分割**: `apps/desktop/renderer/hooks/useDesktopWorkspace.ts` からパネルビューモデル構築・アクション束ねを `workspacePanelBuilders.ts` へ分離（176行 → 85行）。
- refactor: `repository-context` の責務別サブディレクトリ再編および CLI 互換シムの整理（Phase 3）。
  - **ディレクトリ再編**: `src/features/repository-context/` の `domain/`・`application/` 直下にフラット配置されていた 73 ファイルを責務別サブディレクトリ（`indexing/`, `discovery/`, `context-pack/`）へ整理（直下は共通コア `Project.ts` / `CandidateFile.ts` / `SourceExcerpt.ts` および `ports.ts` のみに集約）。
  - **CLI 互換シム削除**: 再エクスポート専用だった `apps/cli/contextCommand.ts` を削除し、参照元を `apps/cli/commands/contextCommand` へ統一。
- refactor: DDD 依存方向チェックの機械化および境界違反・`SkeletonService` 二重実装の解消（Phase 2）。
  - **DDD 依存方向チェック自動化**: `scripts/check-standards.ts` に AST ベースの import 境界検査（`domain`→上位層/Node組み込み/`vscode`、`application`→`infrastructure`/`vscode`、および違反時の非 0 終了）を追加（既存の VSCode 拡張 Application 層 5 ファイルは縮小専用の既知例外として明示）。
  - **`SkeletonService` 一本化と `engine` 境界是正**: `ISkeletonGenerator` ドメインポートを新設し、`OutputEngine` / `BudgetOptimizer` の infrastructure 直接依存を解消。同名の `domain/SkeletonService` を `RegexSkeletonExtractor` へリネームして二重実装を解消。
  - **`repository-context` 逆依存解消**: `analysisPorts.ts` / `RepositoryTargetResolver.ts` の具象クライアント型（`RipgrepClient` / `GitCoChangeClient`）参照を `RipgrepPort` / `RecommendationSourcePort` へ置換。
- refactor: 規約違反・Lint 警告の解消および SQLite Knowledge Graph (V2) 一式の撤去による軽量化（Phase 0 / Phase 1）。
  - **保全ブランチ**: 撤去前のフル状態を `archive/knowledge-graph-v2` ブランチへ保全。
  - **規約違反・Lint 解消**: `DesktopOutputBuilder.ts`（`DesktopOutputHelpers.ts` へ責務分離）、`PatchTargetResolver.ts`、`OmitHealer.ts`、`apps/cli/dispatcher.ts` のファイル長・メソッド長超過を解消し、ESLint の未使用変数・import 警告および空ディレクトリ `src/features/scratch` を整理。
  - **SQLite Knowledge Graph (V2) 撤去**: `repository-context` 配下の `ir/`, `workingset/`, `projection/`, `knowledge/`, `evaluation/`, `language/`, `composition/typescript/`, `GitCliRevisionAdapter`, `ContextPackV2Formatter` 等を撤去し、CLI（`knowledge` コマンド / `--strategy knowledge` / `--projection`）・MCP（`strategy: "knowledge"`）・Desktop（`TaskContextPackV2Handler`, `KnowledgeStatusResolver`, `ContextPackWorkingSetView`, `knowledgeDbStatus`）から V2 分岐と評価用ハードコード（`'codeprep-repo'`, `'eval-head'`）を削除。CLI リファレンス（`docs/reference/cli-reference.md`）を再生成。
- feat(desktop): 前回の作業状態の復元（Phase D）と Phase C の仕上げ。
  - **状態の復元**: 選択ファイル・依頼文とテンプレート・出力形式・パートのサイズ・ZIP の README 設定を `localStorage`（`codeprep:session`）に保存し、次回起動時に復元する。保存するのは UI の設定のみで、解析結果・ファイル内容は保存しない（削除しても再構築不要、表示設定が初期値に戻るだけ）。存在しなくなったファイルの選択は復元しない。ファイル一覧の読み込み前には保存せず、復元前の状態で保存を上書きしない。
  - **`copyPackContent` の秘密情報チェック**: タスクコンテキスト画面の「パックのコピー」にも、コピー前の確認を追加。
  - **曖昧な import 先の通知**: 拡張子なしの import 先が複数のファイルに該当してスキップした場合、その件数を通知する。
- feat(desktop): 関連ファイルの追加と選択内訳の表示（Phase C）。
  - **右クリックで関連ファイルを追加**: 候補ツリーのファイル行を右クリックすると「import しているファイル / import されているファイル / テストファイル / 影響範囲」を選んで選択に追加できる。解析は CLI / MCP と同じ `RelatedRepositoryTargetsUseCase` / `AnalyzeImpactUseCase` を再利用（IPC `findRelatedFiles`、最大30件）。拡張子なしの import 先（`src/b` → `src/b.ts`、ディレクトリは `index.*`）は既知のファイルに解決し、曖昧なものは追加しない。テストの検出は Phase A の `findTestCounterparts` を再利用。
  - **選択の内訳表示**: 選択中のファイルをフォルダ別・拡張子別に件数と推定トークン数で表示（上位7件＋その他）。サイズ不明のファイルは 0 として数え、その旨を表示する。通知はパネルを閉じていても見える位置に移動。
  - **分割出力の続き見出し**: 1 ファイルが上限を超えて分割される場合、続きのパートの先頭に `## File: パス (continued)`（XML は `<!-- continued: パス -->`）を付け、Markdown のコードフェンスも開き直す。
- feat(desktop): ブラウザ LLM への受け渡し機能（Phase B）を追加。
  - **秘密情報チェック**: 出力のコピー・保存・パートのコピー・ZIP 保存の前に、秘密鍵・AWS/GitHub/LLM/Google/Slack/Stripe のキー・JWT・URL 内の資格情報・`password=` 等の代入、および `.env` / 鍵ファイル / 資格情報ファイルを検出し、確認ダイアログを表示（キャンセルで中止）。通知にはルール名と位置のみを表示し、値は出さない。ZIP は main プロセスで対象ファイルを検査（`scanFilesForSecrets`、2MB 超・バイナリは対象外）。判定は domain 層 `safety/SecretDetector`。
  - **出力の分割**: 1 パートの上限トークン数（既定 20,000、最小 1,000）を指定すると、ファイル境界（`## File:` / `<file path=...>`）で分割し、パートごとにコピー可能。各パートに `[Part i/n]` と「最後まで回答を待つ」指示を付与。1 ファイルが上限を超える場合は行単位で分割。domain 層 `handoff/OutputSplitter`。
  - **依頼文テンプレート**: バグ調査 / コードレビュー / 設計相談 / コード解説のテンプレートを選んで編集でき、コピー・保存・最初のパート・ZIP の README の先頭に付与。
  - **ZIP の README 同梱**: ZIP に `README_FOR_LLM.md`（依頼文・ファイル一覧とサイズ・ディレクトリツリー）を同梱（チェックで無効化可）。同名ファイルを選択している場合は `_codeprep/` 配下に置く。
- feat(desktop): ファイル選択ツール「Select files by…」を追加（候補ツリー上部の折りたたみパネル）。
  - **パス貼り付け選択**: ログ・スタックトレース・LLM の回答を貼ると、含まれるファイルパスを選択（置き換え / 追加）。絶対パス・Windows パス・JSON エスケープ・日本語文中のパスに対応し、曖昧なパスと見つからないパスは通知する。照合ロジックは domain 層 `selection/PathReferenceMatcher`。
  - **git 差分選択**: 未コミット変更（HEAD 比較）またはベースブランチ（自動: main/master、指定可）との差分ファイルを選択。未追跡ファイルを含み、削除ファイルは除外。プロジェクトがリポジトリのサブフォルダでも `--relative` で正しく解決。`GitChangedFilesReader`（`shell: false`、ブランチ名を検証）。
  - **テスト自動ペア**: 選択中ファイルに対応するテスト（`*.test.*` / `*.spec.*` / `__tests__` / `tests/` ミラー / `test_*.py` / `*_test.go`）を追加。domain 層 `selection/TestCounterpartFinder`。
  - **選択セット**: 現在の選択に名前を付けて保存し、読み込み（置き換え / 追加）・削除。localStorage に保存し、存在しなくなったファイルは読み込み時に通知。
  - 検索結果の表示中でも全ファイルと照合できるよう、画面側の状態にプロジェクトの全ファイル一覧（`projectFiles`）を保持。
- feat(desktop): 選択ファイルを ZIP で保存する機能を追加（出力パネルの「Save files as ZIP」）。ブラウザの LLM チャットへのアップロード用途。原本をフォルダ構成のまま格納し、複数プロジェクト選択時はプロジェクト名を接頭辞にする。読めないファイルは保存後に Skipped として通知。ZIP 生成は `node:zlib`（deflateRaw / crc32）のみで実装し、依存追加なし（ZIP64 非対応のため 65,535 ファイル / 4GB が上限）。
- build(desktop): Windows 配布ターゲットに `zip` を追加。portable 版は起動のたびに自己展開するため毎回 6〜8 秒かかる（実測）。zip 版は初回の解凍のみで、展開後の起動は win-unpacked と同等（実測 0.5〜2.3 秒）。
- ci(release): GitHub Release のアップロード対象に `dist-desktop/*.zip` を追加。
- feat(analysis): Phase 7N-E Workspace Package Symbol Resolution + Symbol-Preserving Impact Graph
  - **Workspace Package Resolution**:
    - `WorkspacePackageResolver` を新設。Monorepo 内の `package.json`（name, exports, main, module, types）を走査・パースし、パッケージ名（例: `@changesets/config`）からエントリポイントへの解決を可能に。
  - **Re-export Chain Resolution**:
    - `SymbolChainResolver` を新設。`impl.ts::foo` → `index.ts::foo` などの再公開チェーンを最大 3 ホップ追跡し、再公開されたシンボルの識別子セット（Symbol Identity）を維持。
  - **Import Binding & Alias Import**:
    - `RelationClassifier` を強化。Workspace パッケージ経由の named import（`import { foo } from "@mono/pkg-a"`）およびエイリアス import（`import { foo as localFoo } from "@mono/pkg-a"`）を `IMPORTS` (confidence: high, source: `resolved-workspace-binding`) として決定論的にバインド。
    - 同一パッケージの別シンボル import（`import { bar } from "@mono/pkg-a"`）は対象シンボル impact から完全に除外。
  - **Symbol-Preserving Indirect Impact & Barrel Leakage Elimination**:
    - `AnalyzeImpactUseCase` において、re-export barrel ファイル（`index.ts` 等）を起点としたファイルレベル無差別展開を禁止。
    - シンボルターゲットの indirect 展開は、真にシンボルを消費している direct consumers（`imports` / `calls`）のみを経由するように制約。`site/.vitepress/config.ts` や `eslint.config.js` などの無関係なファイルの混入を根本排除。
  - **Context Ranking PoC Harness (Ollama Ornith / Gemini)**:
    - `evaluation/llm-context-ranking/` に小型LLM（Ollama / Ornith 9B）およびクラウドモデル（Gemini 2.5 Flash）を用いた候補再順位付け定量評価ハーネスを新設。
    - `CandidateSnapshot`: 既存CLI Raw JSON（inspect / related / impact）の正規化、重複集約、除外パスフィルタ、Evidence紐付け。
    - `CandidateRanker` & Adapters: `DeterministicRanker`（Baseline）、`OllamaRanker`（HTTP /api/chat）、`GeminiRanker`（REST API、明示承認制）。
    - `RankingValidator`: JSON構文、候補ID完全一致（未知・重複・欠落拒否）、Evidence ID整合性検証。
    - `EvaluationMetrics`: Coverage、Precision@k、Recall@k、MRR、nDCG@k、時間・トークン・コスト計測。
    - オフラインモックによるユニットテストおよび結合テスト（19テスト）を完備。
  - **Phase 7N-F Bounded Symbol-Aware Impact Resolution & Evidence Hop Chain**:
    - `SymbolChainResolver` を強化。ターゲットシンボルを import し同名シンボルを export するラッパー定義（`export function/async function/const <name>`）および workspace パッケージ越しのシンボル解決をチェーン（SymbolChain）として自動登録。親ノードへのホップエッジ（`reexports`, `wrapper`）を `evidenceChain` として追跡。
    - `RelationClassifier` と連携し、ラッパー経由のシンボルインポート（例: `import { readConfig } from "../../utils/read-config.ts"`）を決定論的にバインド（`imports`, `resolved-local-binding`）。同ファイルの別シンボルインポートは厳密に除外。
    - **Evidence 正確性と実在エッジ保存**:
      - 存在しない直接インポートエッジ（`commands/add/index.ts -> parse.ts`）の捏造を完全排除。実在する参照先（`read-config.ts`）を `relatedPath` に記録。
      - Candidate の `evidence` 配列に中間ホップからターゲットまでの解決済みエッジ列を完全保持し、JSON のみから呼び出し経路の機械的復元を可能に。
      - 間接ラッパー経由の候補には明確な reason code `indirect:wrapped-import` を付与し、直接インポート（`incoming:imports`）との機械的区別を実現。
    - `AnalyzeImpactUseCase` において、シンボルターゲットにおける粗いファイル単位 basename 検索による無差別間接展開を排除し、普遍的エントリポイント名（`index` 等）からの設定・ビルドファイル誤検知（False Positives: 9件）を完全一掃。
    - Changesets 実 Dogfood において、Gold-I（変更波及影響 12件）の Candidate Pool Coverage を 41.7% から 100.0% へ飛躍的に向上、P@5: 100.0%, nDCG@5: 1.000 を達成。
  - **Phase 7N-G Orchestrator Boundary Refactor**:
    - **PrepareContextPackDependencies Interface**:
      - `createPrepareContextPackV2UseCase` の引数型から具象の `RepositoryContextContainer` を完全撤廃し、必要最小限の依存（`project`, `fileContentPort`, `discoverUseCase`）のみを定義したインターフェース `PrepareContextPackDependencies` を新設。
    - **Safe Type Boundary in MCP Tool**:
      - `apps/mcp/tools/prepareContextTool.ts` に存在していた `container as unknown as RepositoryContextContainer` の二重強制キャストを撤廃。`McpContextContainer` を型安全に `createPrepareContextPackV2UseCase` に直接注入。
    - **Behavioral & Contract Parity Verified**:
      - CLI `context prepare` の fast / standard / knowledge 各戦略、および `KNOWLEDGE_MISSING` エラー契約の完全一致を検証。Phase 7N-F で導入された impact evidence chain（`imports -> wrapper -> reexports`）の非破壊動作を保証。



## [0.8.27] - 2026-09-26
- feat(analysis): Phase 7N-D Relation Semantics & Ranking Quality Hardening
  - **Self-Generated Artifact Exclusion**:
    - `.codeprep` および `codeprep-output` を `DEFAULT_EXCLUDED_DIR_NAMES` と `RepositoryContextContainer` のデフォルト除外リストに追加。自身の解析出力JSONが次回解析で拾われる問題を根本排除。
  - **Artifact Role Classification Fix**:
    - `classifyArtifactRole` の誤分類を修正。`read-config.ts` や `packages/config/src/parse.ts` が CONFIG ではなく `IMPLEMENTATION` に正しく分類されるよう、ファイル名完全一致・特定拡張子・config命名パターン（`*.config.*`, `package.json`, `tsconfig*.json` 等）のみを `CONFIG` に限定。
  - **Monorepo Test Boundary Hardening**:
    - `extractRelatedTestEvidences` において、monorepo パッケージ境界（`packages/<pkg>/...`）およびファイル名（basename）完全一致を検証。別パッケージの同名テスト（例: `packages/parse/src/index.test.ts`）の誤検知を完全排除。
  - **Relation Ontology & Classification**:
    - `RelationClassifier` を新設。テキスト走査結果を構造解析（`CALLS`, `TESTS`, `REEXPORTS`, `IMPORTS`, `UNRESOLVED_REFERENCE`, `MENTIONS`）し、根拠に基づいたスコア帯と確信度を付与。
    - README / CHANGELOG などの言及（`MENTIONS`）を score 20 / `RECALL_RESERVE` に分離し、PRIMARY impact に居座る問題を解決。
  - **Symbol Binding & False-Positive Elimination**:
    - Qualified Symbol に対する Relation 判定において、import / reexport 文のモジュール指定子を検証。別モジュールからの同名シンボル import を除外。未解決の参照・呼び出しは安全側に倒して `UNRESOLVED_REFERENCE` に降格。
  - **Candidate Deduplication & Corroboration**:
    - `CandidateAggregator` を新設。同一 path が複数 Relation から返された場合に 1 candidate へ集約し、`reasons` と `evidence` をマージ。裏付け関係数に応じた corroboration bonus を付与。
  - **Indirect Dependency Impact (Depth 2)**:
    - `AnalyzeImpactUseCase` にて、direct dependents（構造的依存: calls / imports / reexports のみ、mentions 除外）を起点とする indirect dependents（depth 2）の走査を追加（score: 50, reason: `indirect:dependent-reference`）。
  - **Deterministic Repository Metadata**:
    - `InspectTargetResult`, `RelatedTargetsResult`, `ImpactAnalysisResult` の全出力を `CanonicalRepositoryRef`（`{ id, root: '.', rootPath: '.' }`）に統一し、ホスト絶対パスの漏洩を防止。

## [0.8.26] - 2026-09-26
- feat(analysis): Phase 7N-C.1 Qualified Symbol Target + Deterministic Repository Data Contract Hardening
  - **Qualified Symbol Target Model**:
    - シンボル解決（`inspect`, `related`, `impact`）において、ファイルとシンボルを組み合わせた Qualified Target（`--type symbol <name> --file <path>` / MCP `file` 引数）を公式サポート。
    - 単一名シンボルの同名宣言が複数存在する場合の `AMBIGUOUS_SYMBOL` エラー時、`suggestedAction: "Specify the declaring file with --file."` と宣言ファイル候補一覧（`candidates`）を提示。
    - 指定ファイルが与えられた場合は、そのファイル内にスコープを限定して決定論的に解決。ファイルが存在しない・宣言がない場合は `TARGET_NOT_FOUND` を返却。
  - **Deterministic Structured Data Contract & Stable Ordering**:
    - 解析結果のランダム性を完全排除。同一リポジトリ状態であれば同一の順序・スコア・JSON結果を保証。
    - ソート順序を決定論的 tie-break（`relevanceScore desc` -> `role priority` -> `POSIX path asc` -> `id asc`）に標準化。
  - **CLI / MCP Parity**:
    - CLI: `inspect`, `related`, `impact` の各コマンドに `--file` オプションを追加し、`CANONICAL_COMMAND_CATALOG` および `docs/reference/cli-reference.md` に同期。
    - MCP: `codeprep_inspect`, `codeprep_related`, `codeprep_impact` に `file` プロパティを追加。
  - **CLI Version Management**:
    - `apps/cli/version.ts` および `package.json` のバージョンを `0.8.26` に同期。
    - `scripts/verify-installed-cli.ts` にて `package.json` と CLI のバージョン完全一致バリデーションを追加。
- feat(analysis): Phase 7N-C Repository Analysis API Surface (inspect / related / impact)
  - **Shared Application UseCases**:
    - Application層に `InspectRepositoryTargetUseCase`, `RelatedRepositoryTargetsUseCase`, `AnalyzeImpactUseCase`, `RepositoryTargetResolver` を新設。
    - ファイルおよびシンボルを起点とした事実抽出、関係解決（outgoing / incoming）、関連テスト・ドキュメント・co-change 抽出を統合。
    - 永続 Knowledge DB を前提とせず、Live 解析（`DependencyScanner`, `RipgrepClient`, `GitCoChangeClient`, `filesPort`）と Knowledge Graph のハイブリッドフォールバックによりゼロコンフィグで実行可能。
  - **CLI Surface & Command Catalog**:
    - `codeprep inspect file <path> / symbol <name>`: 対象の定義・メタデータ、直接依存、関連テスト、evidence を出力。
    - `codeprep related file <path> / symbol <name>`: 双方向（outgoing / incoming / both）のリレーション走査と候補抽出。
    - `codeprep impact file <path> / symbol <name>`: 変更時の影響候補（直接被依存、テスト、co-change）を Evidence-backed に返却。
    - `CANONICAL_COMMAND_CATALOG` に追加し、`docs/reference/cli-reference.md` と 100% 同期。
  - **MCP Surface (Semantic Parity 100%)**:
    - MCP Tool `codeprep_inspect`, `codeprep_related`, `codeprep_impact` を新設。CLI と完全に同一の UseCase および Canonical Structured Result を返却。
  - **Contract Integrity & POSIX Path**:
    - 全出力で Windows 区切り文字（`\`）を排除し、`/` 区切りの POSIX 相対パスで統一。
    - `docs/architecture/structured-result-contract.md` に Section 8 (Analysis API Contract) を追加。
  - **Dogfood Evaluation**:
    - 外部リポジトリ（`cli-forge`）にて `inspect`, `related`, `impact` の動作を実測検証。

## [0.8.25] - 2026-09-26
- feat(contract): Phase 7N-B Structured Result Contract Formalization
  - **Canonical Result Model & Shared Public Contract**:
    - Application層（`src/features/repository-context/application/contract/CanonicalResultModel.ts`）に CLI / MCP 共通の正式な結果型 `CanonicalCandidateDto`, `CanonicalEvidenceDto`, `CanonicalPublicEnvelope`, `CanonicalStatusResult`, `CanonicalErrorEnvelope` を新設。
    - アダプタ固有の DTO 重複定義（`CliCandidateDto`, `McpDiscoveredCandidateDto`）を共通 Canonical Model への alias / re-export に統合し、CLI / MCP 間の Semantic Parity 100% を達成。
    - `canonicalResultMapper.ts`: CLI と MCP で重複していた候補・エビデンス変換ロジックを統合。POSIX 正規化、dual score（`score`, `discoveryScore`）、evidence ID 追跡、アーティファクトロール分類を一元化。
  - **Relevance / Confidence の直交分離**:
    - タスク関連度（`relevanceScore`）と事実・根拠の確からしさ（`confidence`: high | medium | low）を明確に分離。
    - `artifactRole` (`IMPLEMENTATION` | `TEST` | `DOC` | `CONFIG` | `OTHER`) と `projectionRole` (`PRIMARY` | `SUPPORTING` | `RECALL_RESERVE`) を体系化。
  - **Public Path Contract & POSIX 準拠**:
    - すべての候補およびエビデンスパスを `/` 区切りの POSIX リポジトリ相対パスに統一。
  - **Contract Documentation**:
    - `docs/architecture/structured-result-contract.md` を新設し、Public JSON Contract（Envelope, Core Models, Path, Roles, Error, Versioning）の仕様を固定。
    - `docs/architecture/product-boundary.md` および `agent-cli-contract.md` に参照を配備。

## [0.8.24] - 2026-09-26
- feat(workflow): Phase 7N-A Product Contract Reset + Development Quality Gate Simplification
  - **Product Contract Reset**:
    - CodePrep の定義を「Repository Analysis API for AI agents and developer tools」として固定。
    - 永続ナレッジベース・高次ドキュメント生成・タスク管理などの責務を排除し、事実・エビデンス・関連性抽出に特化。
    - 内部 SQLite / キャッシュを「Private / Rebuildable / Replaceable / Non-canonical」な実装詳細と定義。
    - インターフェース優先度を「1. CLI / 2. MCP / 3. Desktop」として固定。
    - `README.md`, `AGENTS.md`, `docs/architecture/product-boundary.md` を更新・固定。
  - **Legacy Docs Cleanup & Broken Link Check**:
    - 旧思想（VSCode拡張中心、Knowledge Store中心、重複規約）を含む旧文書（`.ai/ARCHITECTURE.md`, `.ai/DEVELOPMENT_STANDARDS.md`, `.ai/QUALITY_STANDARDS.md`, `.ai/RULE.md`, `docs/development/development-harness.md`）を削除。
    - アクティブなドキュメントからのリンク切れゼロを確認。
  - **Development Quality Gate Simplification**:
    - 3層ゲート（WIP Gate -> Scope Gate -> Phase Close Gate）の明確な運用ルールを `.agents/MECHANIZED_DEVELOPMENT_WORKFLOW.md` および `AGENTS.md` に策定。
    - `verify.ts` のリファクタリング:
      - `executeFinalVerify` から重複テスト（`desktop:test`, `cli:test`, `mcp:test`, `standards:changed`）を完全排除し、包括的な `check` + `cli:verify-install` の2ゲートに集約（実行時間 139秒 -> 109秒、約30秒・21.7%短縮）。
      - `Scope Gate` (`npm run verify:scope -- <scope>`) を新設（`docs`, `cli`, `mcp`, `desktop`, `package`, `domain` に対応）。
      - 便利なエイリアス（`verify:fast`, `verify:scope`, `verify:docs`, `verify:cli`, `verify:mcp`, `verify:desktop`, `verify:final`）を整備。

## [0.8.23] - 2026-09-26

- feat(retrieval): Phase 7M-D Relevance Quality Hardening + Explainable Ranking & POSIX Public Path Contract
  - **Public Path Contract & POSIX 統一 (Windows パス混在の根絶)**:
    - `src/shared/path/pathNormalization.ts`: パス正規化の中核ユーティリティ（`toPosixPath`, `toRepositoryRelativePosixPath`, `isTemporaryOrEditorFile`）を新設。
    - CLI (`apps/cli`) および MCP (`apps/mcp`) の全公開 Contract において、Windows パス（`\`）の混在を完全に排除し、常に `/` 区切りの POSIX 相対パスで統一。
    - Git 未追跡のエディタ一時ファイル（`.~*`, `~$*`, `*.swp`, `*.swo`, `.DS_Store`, `Thumbs.db` 等）を探索対象から確実に除外。
  - **Relevance Signal Model & Explainable Ranking Policy**:
    - `EntryPointCandidate`: 単一スコアから説明可能なシグナル構造（Exact / Anchor, Symbol / Definition, Structural Reference, Related Test, Related Doc, Path Affinity, Pure Lexical）へ分解。
    - `EntryPointCandidateScorer`: 6段階の明確な優先度ポリシー（1: Exact Anchor -> 2: Structural -> 3: Test/Doc -> 4: Path Affinity + Symbol -> 5: Pure Lexical -> 6: Weak Doc / Planning Material）による決定論的ソートと 1-indexed `rank` の付与。
    - **ノイズ低減ルール**: `.ai/plans/`, `comparison/`, `CHANGELOG.md` などの計画・比較・履歴文書について、実装候補を不正に逆転しないよう減衰ペナルティとデモートを適用。
  - **Structured Output Contract (CLI & MCP)**:
    - 公開 Candidate DTO に `relevanceScore`, `rank`, `role` (`IMPLEMENTATION` | `TEST` | `DOC` | `CONFIG` | `OTHER`), `source` (`deterministic` | `semantic` | `manual`) を正式配備。
    - `reasons` に正規化された kebab-case 標準シグナル名（`exact-anchor-match`, `symbol-definition-match`, `structural-reference`, `related-test`, `related-doc`, `path-affinity`, `lexical-match`, `semantic-match` 等）を提供。
  - **Test / Doc Projection**:
    - `ContextPackV2` / `ContextProjection` のロール分類に `test`, `doc` を first-class role として明確化。
  - **Wiring / Build Metadata 調査 (cli-forge Dogfood 分析)**:
    - コマンド登録配線コード（`cli.ts` 等）やビルド設定（`package.json` scripts 等）が上位に入りにくい原因が「順方向 import のみの依存追跡」にあることを特定。逆参照（reverse dependency / caller extraction）の重要性を特定し、将来の課題として記録。
  - **Deterministic Gate A & Semantic Recall 評価**:
    - `dev:eval`: Hit@5 が 85.7% -> 100.0% (+14.3%)、Recall@10 が 61.9% -> 77.4% (+15.5%) に向上。Regression = 0 を実証。
    - 全体テスト（`npm run check`, `desktop:test`, `cli:test`, `cli:verify-install`, `mcp:test`, `standards:changed`）オール PASS。

## [0.8.22] - 2026-09-26

- feat(cli): Phase 7M-B Installable CLI + Agent-Native Discovery
  - **Installable CLI (npm pack / tarball 配布 & PATH からの実行)**:
    - `dist-cli/index.js`: esbuild によるスタンドアロン Node.js バンドル（minify適用により 3.5MB、起動時間 < 800ms）。
    - `package.json`: `bin: { codeprep: "./dist-cli/index.js" }`, `files` を厳選（7ファイル、tarball 2.3MB）、`engines: { node: ">=22.0.0" }`。
    - グローバルインストールおよびクリーン再インストール（uninstall -> install -> run）の成立性を検証。
  - **CWD Independence (外部リポジトリからの完全独立実行)**:
    - 外部の任意ディレクトリ（Small TS, Medium React, Non-TS Python）から `codeprep` を直接呼び出し、リポジトリ探索およびコンテキスト生成が正常に動作することを保証。
  - **Agent-Native Discovery & Root Help の強化**:
    - `codeprep --help`: AI エージェントが最初に読んだ際に直感的に進める「What CodePrep does」「Typical flow」「Discover all commands」を整備。
    - `codeprep --version`: `codeprep 0.8.22` を正式Contractとして出力。`--json` での `{ version: "0.8.22" }` 出力に対応。
    - `docs/integration/agent-bootstrap.md`: エージェント向け最小 Bootstrap 指針（3行プロンプト）および推奨実行フローを整備。
    - `docs/guides/install-cli.md`: インストール・検証・アンインストールガイドを整備。
  - **Knowledge Bootstrapping & リカバリー契約**:
    - `--strategy knowledge` 指定時にデータベースが存在しない場合、`KNOWLEDGE_MISSING` (exit code: 3) と実在するコマンドによる回復指針（`suggestedAction`）を構造化返却。
  - **パッケージ検証自動化 & 総合評価**:
    - `scripts/verify-installed-cli.ts`: npm pack 生成、tarball 検査、外部 CWD 実行、dev/installed 間の Semantic Parity 100% の自動検証ゲートを配備。
    - `scripts/evaluate-cli-distribution.ts`: 外部リポジトリ 3 種での検証、各コマンドの高速起動（平均 700〜850ms）、エージェント自己発見シミュレーション（無効コマンド 0 件で有用コンテキスト取得）を実証。

## [0.8.21] - 2026-09-26
- feat(cli): Phase 7M-A CLI Agent UX Hardening + Canonical Command Catalog
  - **CLI Taxonomy の体系化 & Canonical Command Catalog (SSoT) 導入**:
    - `CANONICAL_COMMAND_CATALOG`: 全 CLI コマンド仕様（オプション、終了コード、入出力形式、使用例、MCP対応、共有UseCase）を Single Source of Truth として定義。
    - `codeprep commands --json`: AI エージェントが実行時に利用可能なコマンド群を機械可読 JSON で自律探索可能に。
    - `codeprep commands`: 人間向けに整形されたコマンド一覧テーブルを表示。
  - **ドキュメント自動生成 & 乖離検知 (Zero Documentation Drift)**:
    - `docs/reference/cli-reference.md`: Catalog よりコマンドリファレンスおよびエージェント向け推奨フローを完全自動生成。
    - `npm run cli:docs` (生成) および `npm run cli:docs:check` (差分検証ゲート) を新設。
  - **Agent 向け入出力契約 (Agent-oriented Output Contract)**:
    - stdout: 成功結果のみ（純粋な JSON または Markdown）を出力し、進捗ログや警告の混入を厳禁化。
    - stderr: 診断・進捗（`[codeprep-cli]`）およびエラー（`[codeprep-cli:error]`）のみに完全分離。
    - 終了コードの標準化: `CLI_EXIT_CODES` (0: SUCCESS, 1: UNEXPECTED_FAILURE, 2: INVALID_ARGUMENTS, 3: KNOWLEDGE_MISSING, 4: KNOWLEDGE_STALE, 5: REPOSITORY_UNAVAILABLE, 6: ENTITY_NOT_FOUND)。
    - 構造化エラーレスポンス: JSON モード時、`{ schemaVersion: 1, ok: false, error: { code, message, suggestedAction } }` を stdout へ出力。
  - **Non-interactive / パイプライン連携 / オプション拡張**:
    - `--stdin`: 標準入力からタスク文字列を直接流し込むシェルパイプラインに対応。
    - `--quiet`: stderr の非必須ログ出力を抑制。
    - `--output`: ファイルへの直接保存に対応。
  - **CLI / MCP 100% Semantic Parity & 既存 CLI 後方互換性**:
    - `status`: MCP `codeprep_workspace_status` と同一の判定ロジックを共有。
    - `context pack`: MCP `codeprep_build_context_pack` と同一のコンテキスト生成ユースケースを共有。
    - 既存の `npm run context -- --task "..."` 呼び出しおよび各種フラグ（`--goal`, `--file`, `--symbol` 等）を `context prepare` のエイリアスとして 100% 後方互換維持。

## [0.8.20] - 2026-09-21
- feat(desktop): ウィンドウサイズ最大化・バージョン表示・重複走査根絶・Related suggestionsデフォルトOFF
  - **画面サイズへの自動フィット・ウィンドウ最大化**:
    - `main.ts`: 起動時に `window.maximize()` を実行しディスプレイ全体を有効活用。初期サイズを 1400x900、最小サイズを 1000x700 に拡大。
    - `desktop-layout.css`: 複数プロジェクト登録時に一覧が窮屈だった `.project-list` の `max-height` を 80px から 240px に拡張し、サイドバー（`.projects-drawer`）の幅も 320px に拡大。
  - **画面タイトルおよびヘッダーへのバージョン表示**:
    - ウィンドウタイトルに `CodePrep Desktop v0.8.20` を設定（OSタイトルバー）。
    - アプリ画面ヘッダー（`AppShell.tsx`）にもバージョンバッジ（`v0.8.20`）を表示し、実行中のバージョンを一目で把握可能に改善。
  - **プロジェクト走査の重複・再走査の完全根絶（files foundチラつき解消）**:
    - `saveProject`: プロジェクト追加時、既存プロジェクトの再走査を完全スキップし、新規追加プロジェクトのみを単一走査して候補一覧にマージする方式に最適化。
    - `deleteProject`: 削除時に全プロジェクトを再走査していた無駄を撤廃し、メモリ上の候補から即座にフィルタ除外。
    - `fileCandidates`: 複数プロジェクト走査時の並行 IPC 衝突を解消するため直列実行化。
  - **Related suggestions のデフォルト全チェック解除**:
    - `defaultRecommendationSettings`: `markdownLink`, `nameHeading`, `gitCoChange`, `directoryProximity` の全 4 項目をデフォルト `false`（OFF）に変更。不要な関連ファイルが自動選択されないよう改善。

## [0.8.19] - 2026-09-21
- fix(desktop): `listProjectFiles` の AbortSignal / options 参照エラー（TypeError: Cannot read properties of undefined）の解消
  - **ローカルコントローラによる `activeScanController` 競合・NULL 参照の完全防止**:
    - `DesktopHandlers.ts`: 複数プロジェクト同時走査や走査完了時にグローバル変数 `activeScanController` が `undefined` にクリアされた際、後続の `fetchFileSizes` で `activeScanController.signal` を参照して `TypeError: Cannot read properties of undefined (reading 'signal')` が発生し、ツリーが `no candidates yet` になる問題を修正。
    - 関数スコープの不変なローカル `controller` を参照する設計に改修し、確実に有効な `controller.signal` を渡すよう堅牢化。
  - **`resolveOptions` の安全化**:
    - `ProjectFileTree.ts`: `options` に `undefined` や `null` が渡された場合でも安全に `{ useGitignore: true }` を補完するようガードを追加。

## [0.8.18] - 2026-09-21
- perf(scan): Git リポジトリ走査における `git ls-files` 高速パスの実装
  - **Git リポジトリでの一括取得（ファイル走査を 0.25 秒に短縮）**:
    - `GitLsFilesScanner`: プロジェクト直下に `.git` が存在する場合、C言語レベルで高速動作する `git ls-files -c -o --exclude-standard` を利用して全ファイル一覧（Tracked＋Untracked）を一度のコマンド実行で一括取得する高速パスを新設。
    - 従来の数千回に及ぶ `readdir` およびファイルシステム探索を丸ごとスキップし、走査コストをミリ秒単位（2,860 ファイル規模でも約 0.25 秒）に圧縮。
  - **安全なオプションと環境互換性**:
    - `-c core.quotepath=false`: 日本語や特殊文字を含むファイル名がエスケープされず正常に扱えるよう設定。
    - `-c safe.directory=*`: WSL UNC（`\\wsl.localhost\...`）や別ユーザー所有リポジトリでの dubious ownership による Git エラーを回避。
  - **安全なフォールバック設計**:
    - `.git` が存在しないフォルダ、Git 未導入環境、`useGitignore: false` 設定時、またはコマンド失敗時は即座に従来のディレクトリ Walk 処理へフォールバックし、既存動作を 100% 保証。

## [0.8.17] - 2026-09-21
- perf(desktop): WSL UNC パス（ネットワークフォルダ）でのファイル走査・サイズ取得の大幅高速化
  - **`realpath` 重複呼び出しの完全撤廃（RPC 5,700回削減）**:
    - `ProjectFileContentReader`: 従来 `getProjectFileSize` で 1 ファイルあたり `realpath(rootPath)` と `realpath(path)` の計 2 回の重いネットワーク UNC RPC を実行していた（2,860 ファイルで約 5,720 回）のを撤廃。
    - 文字列境界チェック `resolveProjectFile` ＋ `stat` のみに改修し、WSL/ネットワークフォルダへの RPC を 1 ファイル 1 回の `stat` に削減。
  - **ファイルサイズ一括取得の並行度制御（Concurrency Worker Pool）**:
    - `DesktopHandlers.ts`: 従来全走査ファイルに対して `Promise.all` で一斉に RPC を発行していたのを、concurrency: 32 の制御されたワーカープール方式に刷新。Windows UNC / WSL 9P サーバーのソケット・バッファ詰まりによるタイムアウト・ハングを解消。
    - サイズ取得ループ内でも `activeScanController.signal` による即時中断（Cancel）を検知。
  - **パス計算の O(1) 連結化と再帰・シンボリックリンクガード**:
    - `ProjectFileTree.ts`: 各ファイルで `relative(context.root, full)` という重い UNC パス解析文字列処理を行っていたのを親ノードからの `${currentRel}/${entry.name}` 連結（O(1)）に最適化。
    - `entry.isSymbolicLink()` のスキップにより、無限循環や別ドライブ脱出によるハングを防止。
    - 最大深度ガード（depth > 30）およびパーミッションエラー保護（`readSafeEntries`）を導入。

## [0.8.16] - 2026-09-21
- fix(desktop): 大規模プロジェクト・WSL環境でのファイル走査最適化、進捗表示、および中断（Cancel）機能の追加
  - **不要ディレクトリの即時スキップによる走査爆発防止**:
    - `ProjectFileTree`: `node_modules` や `.git` などの `DEFAULT_EXCLUDED_DIR_NAMES` に一致するディレクトリを、相対パスマッチに頼らずディレクトリエントリ名単体で即座に O(1) スキップするよう修正。WSL / UNC パス等での相対パス不整合による `node_modules` 再帰潜入（20,000ファイル化）を根本解消。
  - **Candidate ツリー構築の O(N) Trie 高速化**:
    - `candidateTree.ts`: 階層ごとの全候補総当たり（O(N²)・1億回ループ）によりメインスレッドが完全停止・フリーズしていた問題を解決。1パスの Trie 木（Map 構造）構築アルゴリズムに刷新し、20,000 ファイルでも 30ms 程度で瞬時にツリーを描画可能に最適化。
  - **Choose ボタンのダイアログ中ローディング誤表示の修正**:
    - `ProjectPanel`: フォルダ選択ダイアログ表示中は「走査中」にせず、フォルダが実際に決定されて追加処理が開始された時のみ走査中インジケーターを表示するよう修正。
  - **走査ファイル数進捗（Progress）表示**:
    - 走査中に検出されたファイル数をリアルタイムに取得し、「プロジェクトを走査しています... (〇〇 files found)」と表示。
  - **走査中断（Cancel / Stop）機能の実装**:
    - 走査中にインジケーター内に「Cancel」ボタンを配置。ユーザーが途中で走査を中断できるよう、Renderer および Main プロセス（`AbortSignal` / `cancelScanProjectFiles` IPC）に即時中断処理を導入。
  - **デスクトップ起動時ローディング表示と二重起動防止**:
    - `index.html`: JS/React ロード前から即座に画面中央に CodePrep ロゴと「デスクトップを起動しています...」スピナーを描画するインラインスプラッシュ画面を組み込み、起動中のフィードバックを即座に提供。
    - `main.ts`: `backgroundColor: '#1e1e1e'` を設定し起動時の白いチラつきを排除。
    - `main.ts`: `app.requestSingleInstanceLock()` を導入し、起動待ち時のアイコン連打による多重起動を防止（2重目のプロセスは終了し、既存ウィンドウを自動フォアグラウンド化）。
    - `refreshProjects`: 起動時の登録プロジェクト走査中にもインジケーターを表示し、バックグラウンド読み込みを可視化。

## [0.8.15] - 2026-09-21
- perf(tree): リモートディレクトリ走査のアルゴリズム最適化およびローディングスピナー（Loading Spinner）の追加
  - **ローディングスピナー追加**:
    - `vscode.window.withProgress`（`location: { viewId: 'codeprep.fileTree' }`）により、ツリーデータ取得中に VSCode ネイティブの進行スピナー/プログレスバーを表示
    - `FileNode.createLoadingNode`: `isLoading` フラグおよび `ThemeIcon('loading~spin')` アイコンによるローディングスピナー表示をサポート
    - `treeView.message`: ロード中の状態メッセージ（「読み込み中...」）の表示と完了後の自動消去に対応
  - **アルゴリズム刷新・高速化**:
    - `DirectoryCache`: ディレクトリ走査結果のインメモリキャッシュを導入し、リモート環境での重複ファイルシステムアクセスを削減
    - **親相対パス継承による O(1) パス解決**: 子ノード構築時に親ノードの `relativePath` を直接継承することで、`path.relative` と正規化処理の多重呼び出しを完全排除
    - **不要遅延の撤廃**: 起動時および手動リフレッシュ（`codeprep.refreshTree`）時の多重 `setTimeout`（1000ms）を排除し、`refreshImmediate` による即時ロードを実現
  - **Desktop ProjectPanel ローディング化**:
    - `Add` ボタン: プロジェクト追加処理中に「`Adding...`」およびインラインスピナーを表示し、ボタンを `disabled` にして二重送信を防止
    - `Choose` ボタン: フォルダ選択〜プロジェクト追加処理中もボタンを `disabled` に制御
    - 走査インジケーター: プロジェクト登録およびファイル走査中に「プロジェクトを走査しています...」のバナーとスピナーを表示

## Phase 7L-A
- feat(context): Phase 7L-A Context Request / Context Projection Foundation 実装（`docs/architecture/context-request-projection.md`）
  - 「単一Taskのパッキングツール」から「Work Context Compiler」への拡張基盤を構築
  - **Domain 層**:
    - `ContextIntent`: 意図の宣言的定義（`change`, `review`, `understand`, `impact`, `investigate`, `document`, `test`）
    - `ContextAnchor`: 起点情報の宣言（`file`, `symbol`, `text`, `directory`, `git-diff`）
    - `ContextScope`: 探索境界の宣言（`auto`, `file`, `directory`, `feature`, `repository`）
    - `ContextRequest`: 仕事の意図と制約を包括する不変オブジェクト
    - `ContextProjection`: Intent に応じた構造化射影モデル（`RequestSummary`, `ProjectionEntry`, `ProjectionEvidence`, `ProjectionExclusion`, `ProjectionMetrics`）
  - **Application 層**:
    - `QueryInputCompiler`: `ContextRequest` を IR 検索・スコープフィルタ・バジェットオーバーライドへ安全に変換・正規化
    - `ChangeContextProjectionPolicy`: `ContextPackV2` から `ContextProjection` へのロール判定（`primary-target`, `supporting`, `test`, `doc`）、アンカー寄与追跡、スコープ外除外記録
    - `PrepareContextProjectionUseCase`: リクエストからパイプラインを実行し `projection` と `contextPackV2` を同時生成
  - **Adapters & 後方互換性**:
    - CLI (`apps/cli`): `--goal`, `--intent`, `--file`, `--symbol`, `--scope`, `--projection` をサポート。従来の `--task` は自動的に Legacy Task Request へ変換され完全互換
    - MCP (`apps/mcp`): `codeprep_prepare_context` 入力スキーマを拡張し、`projection: true` 時の `ContextProjection` 出力をサポート
    - Desktop (`apps/desktop`): `TaskContextPackV2Handler` を `PrepareContextProjectionUseCase` 経由へ移行し、`contextProjection` を追加。UI/IPC との完全互換を維持
  - **成果と検証**:
    - **Desktop / CLI / MCP Semantic Parity**: **100.0%**
    - **5 必須シナリオ（Goal only, File Anchor, Symbol Anchor, Directory Scope, Legacy task）**: 全 PASS
    - 全体テスト・品質ゲートすべて PASS

## [0.8.14] - 2026-09-20
- fix(wsl): Remote WSL および WSL UNC パスにおけるファイルツリー・パス解決の不具合修正

  - **Remote WSL URI 透過対応**: VSCode Remote WSL 接続時（`vscode-remote://` スキーム環境下）に `vscode.Uri.file` の決め打ちによりローカルファイルシステムが誤参照され、ファイルツリーが表示されない（空になる）問題を根本解消
    - `VSCodeFileSystem`: `rootUri` に基づくリモート URI 解決機構（`resolveUri`）を実装し、リモート接続環境下でも透過的なディレクトリ走査・ファイル読み書きを実現
    - `FileNode`: `uri` オプションをサポートし、リモート URI を保持することでファイルツリーのアイコン表示およびファイルオープン操作が正常に動作するよう修正
    - `FileTreeProvider`: `FileTreeOptions` を通じた `rootUri` サポートを追加し、リモート URI ベースの `RelativePattern` によるファイルシステム監視とツリーノード構築を実現
    - `VSCodeWorkspaceRepository`: `rootUri` および `vscode.workspace.asRelativePath` による確実な相対パス解決を実装
    - `VSCodeWorkspacePathResolver`: リモート URI を用いたファイル存在確認および fallback 検索に対応
  - **WSL パス相互解決・抽出強化**:
    - `pathMatchUtils`: WSL UNC パス（`//wsl$/...`, `//wsl.localhost/...`）と Linux POSIX パス（`/home/...`）の相互プレフィックス解決・照合を実装
    - `ClipboardPathExtractor` / `ClipboardSelectionUseCase`: `$` 記号や UNC パス形式（`\\wsl$\...`）に対応し、WSL パスをクリップボードから正常に検出・選択可能に改善
    - `CommandRegistry`: リモート URI の相対パス取得および `extractFsPath` を強化

## Phase 7K-A
- feat(desktop): Phase 7K-A Desktop Context Pack v2 Integration / Knowledge Strategy 統合（`docs/architecture/desktop-context-pack-v2-integration.md`）

  - 既存のコードベース探索・パッキング UX および下位互換性を完全に維持したまま、Desktop UI (`apps/desktop`) に Knowledge Graph Strategy (`strategy: 'knowledge'`) および Context Pack v2 を統合
  - **Single Source of Truth**: UI 専用の再実装を排除し、コアアプリケーション層の `createPrepareContextPackV2UseCase` を直接利用して Desktop / CLI / MCP の完全な振る舞いの一致を保証
  - **UI / Renderer 拡張**:
    - `WorkspaceStatusHeader`: Knowledge DB (v2) の稼働状態（`ready`, `missing`, `stale`, `dirty`）および警告メッセージを表示
    - `ConfidenceSummary`: パッキング戦略選択肢に `Knowledge Graph (v2)` を追加
    - `TaskContextInputArea`: Knowledge Strategy 選択時は自動探索により Entry Point 入力なしでも `Prepare Context (v2)` がワンクリックで実行可能な UX を実現
    - `ContextPackViewer`: タブ切替（`Markdown`, `Working Set`, `Code`, `JSON`）、Scope / Budget / Compression などの Metrics バー、およびマルチフォーマット（Pack, Markdown, JSON）コピーを実装
    - `ContextPackWorkingSetView` (新規): `CORE`, `SUPPORTING`, `RECALL_RESERVE` のグルーピング、スコア・トークン・粒度・選定理由・行範囲の展開表示
  - **Backend / IPC 拡張**:
    - `DesktopApi`: `DesktopPackStrategy`, `contextPackV2`, `knowledgeDbStatus`, `budget`, `explicitPaths` の型拡張
    - `TaskContextRequestParser`: `strategy: 'knowledge'` パース対応
    - `TaskContextPackV2Handler` (新規): 最新 snapshot ID 解決と v2 生成バックエンドオーケストレーション
    - `KnowledgeStatusResolver` (新規): SQLite 知識ストアと Git リビジョン照合による同期ステータス判定
  - **共通層フォーマッタ**:
    - `ContextPackV2Formatter` (新規): Context Pack v2 を Markdown および プロンプト用テキスト（行範囲・粒度明記）に構造化整形するロジックを集約し、CLI / Desktop 間で再利用
  - **検証と実測成果**:
    - **Desktop / CLI / MCP Semantic Parity**: **100.0%** （`DesktopKnowledgeParity.test.ts`）
    - **実リポジトリ Dogfooding (3 Tasks)**:
      - Task A (Narrow): Latency 1,364ms, Tokens 3,958, Compression 74.2%, Core 3
      - Task B (Cross-layer): Latency 1,541ms, Tokens 4,450, Compression 79.5%, Core 3
      - Task C (Docs+Impl): Latency 3,275ms, Tokens 6,022, Compression 62.5%, Core 4
      - 平均 Latency 2,060ms, 平均トークン 4,810 tokens, 平均選択ファイル数 8.3
    - **下位互換性**: 既存の探索・パッキング UX および全テストスイート（全 28 テストファイル、159 テスト）すべて PASS、Legacy 回帰なし（0%）
    - 品質ゲート（`npm run check`, `npm run desktop:test`, `npm run cli:test`, `npm run mcp:test`, `npm run lint:standards:changed`）すべて PASS
- feat(ir): Phase 7J-A Deterministic Query Expansion / Seed Recall Improvement 実装および Closeout 修正（`docs/architecture/deterministic-query-expansion.md`）
  - 外部 LLM / Vector DB を一切使わず、ローカルの SQLite IR 知識ストアから決定論的語彙インデックス（`RepositoryVocabularyIndex`）をメモリ上に構築・キャッシュする機構を実装
  - キャメルケース・ケバブケース・ASCII/CJK境界・拡張子除去を行う `IdentifierNormalizer`、英語屈折変化を正規化する `QueryMorphology`、2〜3トークンの連語照合を行う `PhraseMatcher` を導入
  - 語族照合（Term-Family Matching）・複合識別子展開（Compound Identifier Matching）・形態素展開をパイプライン化した `DeterministicQueryExpander` を実装し、タスク文から高精度な展開クエリ群を自動生成
  - `SeedScorer` において完全一致・前方一致・ファイル名一致・見出し一致、展開手法ボーナス、非本番減点、曖昧語ペナルティ（Ambiguity Penalty）を統合した精密スコアリングを導入
  - **Downstream Regression の解消（Closeout 修正）**:
    - **問題の特定**: Query Expansion による Subgraph Recall 向上（77.4%）の一方で、下流の Working Set Selection においてスコア 1.000 の高信頼度シード（TASK-01 の `RepositoryIndexMapper`, `StructuredKnowledgeMapper` 等）が Supporting 最低優先度（priority 7）に転落し、Supporting 枠超過で切り捨てられていた優先度逆転バグを特定
    - **モジュール粒度スコープ判定の適正化**: `AdaptiveBudgetResolver` の feature 抽出粒度を `features/<feature>/<layer>` へ細分化し、`TaskScopeClassifier` において多数の高信頼度シード（>=3）が複数モジュール（>=2）に跨る協調修正タスクが過剰に NARROW（上限5ファイル）に縮退する問題を解消
    - **シード優先度の多層保護**: `CandidateClassifier` において超高スコア（>=0.95）シードを CORE（priority 2）に昇格させ、Supporting に回るシードも priority 2.5 で dependency (3) や test (4) より上位で保護
  - Golden Set (7 Tasks) 最終実測成果：
    - **Hit@5**: 71.4% $\to$ **100.0%** (+28.6pt 向上、全タスクが Top 5 に到達)
    - **Hit@10**: 85.7% $\to$ **100.0%** (+14.3pt 向上)
    - **Subgraph Recall@10**: 61.9% $\to$ **77.4%** (+15.5pt 向上)
    - **Subgraph MRR**: 0.620 $\to$ **0.809** (+0.189 向上)
    - **TASK-01 Must-Have Recall**: 25.0% $\to$ **75.0%** (+50.0pt 大幅改善、シード・Mapper 脱落を完全解消)
    - **Context Pack Must-Have Recall**: Phase 7I-A Baseline 72.6% $\to$ **77.4%** (+4.8pt 純増、中間回帰 65.5% から完全回復)
    - **平均クエリ処理時間**: **174.6ms** (Baseline 133ms に対し 1.31倍、許容上限2倍以内)
    - **平均トークン数**: 9,828 $\to$ **4,227 tokens** (-57.0% 削減、圧縮率 71.0%)
    - **CLI / MCP Semantic Parity**: **100.0%** を完全維持
  - Holdout Set (5 Tasks) 汎化性能・Cold/Warm 計測：
    - **Cold Query Duration (初回インデックス構築込み)**: **509.5ms**
    - **Avg Warm Query Duration**: **317.3ms**
    - **Avg Seeds Recall@10**: **80.0%**
    - **Avg Subgraph Recall@10**: **80.0%**
    - **Avg Context Pack Recall**: **80.0%** (5タスク中 4タスクで 100% 達成)
    - **HOLDOUT-05 (Docs中心) 分析**: ドキュメント間の参照関係（`DOC_RELATION`）不足によりグラフ展開でドロップする課題を特定、Phase 7J-B へ DEFER
  - BLOCKER = 0, Final Verify (check, desktop:test, cli:test, mcp:test, standards:changed) PASS を確認

## [Unreleased] - Phase 7I-A
- feat(context-pack): Phase 7I-A Adaptive Working Set Budget / Context Pack Right-Sizing 実装および仕様策定（`docs/architecture/adaptive-working-set-budget.md`）
  - Task の構造的スコープ（**NARROW / STANDARD / BROAD**）と知識グラフ特徴量（主要モジュール集中度 `dominantFeatureRatio`、トップスコア、シード数など）に応じて Working Set 予算枠（ファイル数・トークン数・Recall Reserve枠）を動的に決定する `TaskScopeClassifier`、`AdaptiveBudgetPolicy`、および `AdaptiveBudgetResolver` を実装
  - 決定根拠を透明化・説明可能にする `AdaptiveBudgetDecision` DTO（`source`, `scope`, `budget`, `signals`, `reasons`）を導入し、CLI Markdown 出力および MCP 構造化レスポンス（`metrics.budgetDecision`）へ統合
  - ユーザー明示指定の最優先（`Explicit Budget Override > Adaptive Budget`）を保証し、`budget` や `tokenLimit` が指定された場合は明示値を優先しつつ、未指定時は自動的に適正枠を解決
  - スコープ連動の早期終了（**Stop Selection Early**）を `WorkingSetBudgetApplier` に実装：CORE ノード（優先度 1〜2）を確実に保護した上で、限界効用逓減（Diminishing Returns: スコア急落・低関連度ノード）を検知して不要な SUPPORTING ファイルの詰め込みを早期打ち切り
  - スコープに応じた Recall Reserve 枠の可変化（Narrow: 1, Standard: 2, Broad: 3）を導入し、上位精度と広範リコールのバランスを最適化
  - CLI / MCP Semantic Parity 100% 一致を完全維持（オラクルテスト `CliMcpParity.test.ts`）
  - Golden Set (7 Tasks) 実測において、**Must-Have Recall 72.6% $\to$ 72.6% (完全維持)** を達成しつつ、**平均ファイル数を 9.6 $\to$ 6.4 ファイル (-33.3% 削減)**、**平均トークン数を 9,828 $\to$ 6,450 トークン (-34.4% 削減)**、**圧縮率を 68.4% $\to$ 77.3% (+8.9pt 向上)** へと大幅な Right-Sizing を実現
    - NARROW (5 tasks): 平均 9.4 $\to$ 5.0 ファイル (-46.8%), Recall 76.7% 維持
    - STANDARD (1 task): 平均 10.0 $\to$ 8.0 ファイル (-20.0%), Recall 25.0% 維持
    - BROAD (1 task): 平均 10.0 $\to$ 12.0 ファイル (+20.0%), Recall 100.0% 維持
  - Agent Dogfooding (3 Tasks) において、前フェーズの課題であった **上限到達率（Pack Cap Hit Rate）100% $\to$ 67.0% への解消** を達成し、着手前閲覧ファイル数 1 ファイル、手動検索 0 回、初手編集 9.8 秒 (5.5倍 高速化) の高効率を完全維持
  - Dev-Harness（`repositoryEval.ts`, `reportBuilder.ts`）に `AdaptiveBudget` 比較評価テーブルおよび `unusedRecommendationRatio` メトリクス出力を統合
  - コード規約（最大 300 行 / 30 行 / 複雑度 5 制限）を全モジュールで完全遵守

## [Unreleased] - Phase 7H-B
- feat(mcp): Phase 7H-B Context Pack v2 → MCP / Agent Consumption Integration 実装および仕様策定（`docs/architecture/context-pack-v2-agent-integration.md`, `docs/guides/agent-quickstart.md`）
  - Context Pack v2（Working Set: CORE / SUPPORTING / RECALL_RESERVE）を外部 AI コーディングエージェント（Claude, Codex, Gemini 等）が直接取得・消費できる MCP ツール `codeprep_prepare_context`（`strategy="knowledge"`）を統合
  - CLI と MCP で同一の Application UseCase（`PrepareContextPackV2UseCase`）を唯一のオーケストレーション元とする単一ソースオブトゥルース設計を確立し、同一タスク・同一バジェットにおける **CLI / MCP Semantic Parity 100% 一致** を実現（オラクルテスト `CliMcpParity.test.ts`）
  - MCP 入力スキーマに `strategy` (`fast` / `standard` / `knowledge`), `budget` (`maxFiles`, `maxTokens`), `explicitPaths` を追加し、既存の引数や呼び出しとの完全な後方互換性（Legacy compatibility）を維持
  - Machine-readable structured output（`schemaVersion: "2"`, `workingSet`, `context`, `excluded`, `metrics`）により、エージェントが「何を最初に読むか」「なぜ含まれるか」「どこまで読めばよいか」「何が予算都合で除外されたか」を即座に判断可能に
  - ナレッジベースの不整合（DB不存在時の actionable error、Snapshot revision不一致時の stale 警告、Dirty Working Tree 警告、破損DBエラー、No Seed フォールバック）を安全にハンドリングするヘルスチェックポート連携を実装
  - `SYMBOL_RANGE` 5件（interface, class, method, function, type）および `DOC_SECTION` 3件（H1, H2, code fence 混在）の抽出境界精度と安全な `FULL_FILE` フォールバックをオラクルテスト `GranularityValidationOracle.test.ts` で実証
  - 3 つの典型タスク（単一 UseCase 変更、Port/Adapter/DI 跨ぎ、Docs + 実装跨ぎ）での Agent Dogfooding 実測を実施：
    - 着手前閲覧ファイル数: 平均 8.0 $\to$ **1.3 ファイル (-83.8% 削減)**
    - 手動検索回数: 平均 3.7 $\to$ **0.0 回 (-100% 削減)**
    - 初回編集着手時間: 平均 54.0 秒 $\to$ **9.8 秒 (5.5倍 高速化)**
    - Changed but not recommended: **0 件 (漏れゼロ)**
    - Recall Reserve 活用: Task C で `docs/mcp.md` を救出しドキュメント変更漏れを防止
    - Pack Saturation (Cap Hit Rate): **33.3%**（上限張り付き傾向を解消）
  - Dev-Harness（`repositoryEval.ts`, `reportBuilder.ts`）に `AgentConsumptionEvaluator` を統合し、`npm run dev:eval -- --phase 7h-b` による客観的実測評価レポート生成を自動化
  - 第三者向けクイックスタートガイド（`docs/guides/agent-quickstart.md`）および問題起点・実測値に基づく `README.md` の更新を実施
  - コード規約（最大 300 行 / 30 行 / 複雑度 5 制限）を全モジュールで完全遵守

## [Unreleased] - Phase 7H-A
- feat(context-pack): Phase 7H-A Relevant Subgraph → Working Set → Context Pack v2 実装および仕様策定（`docs/architecture/context-pack-v2.md`）
  - Relevant Subgraph の広範な探索空間から、AI Coding Agent が作業開始できる最小十分な Working Set を決定論的に選択・圧縮する `WorkingSetSelector` および `PrepareContextPackV2UseCase` を実装
  - 3-Tier モデル（**CORE** / **SUPPORTING** / **RECALL_RESERVE**）を導入し、Graph Query の高い上位精度（MRR 0.714）を維持したまま、旧 Candidate Discovery が強かった広範な Recall を確実に回復
  - トークン・ファイル・ノード・バイト数を制約する決定論的 LLM 非依存の `WorkingSetBudget` モデルを定義し、超過理由（`budgetExceeded`, `lowerPriority`, `duplicateCoverage`, `weakEvidence`）を明示
  - ファイル・シンボル重複排除（Deduplication）とシンボルレンジマージ、および安全なフォールバック機構（`FULL_FILE`, `SYMBOL_RANGE`, `DOC_SECTION`, `METADATA_ONLY`）を備えた `DefaultSourceExtractor` を実装
  - ノード種別・エッジ関係・パス規則から機械的にコンテキストロールを割り当てる `RoleAssigner`（`target`, `dependency`, `test`, `architecture`, `specification`, `supporting`）を実装
  - `ContextPackV2` 契約（`schemaVersion: "2"`, `workingSet`, `context`, `excluded`, `metrics`）を策定し、Included / Excluded の完全な説明可能性（Explainability）を保証
  - CLI（`apps/cli`）に `--strategy knowledge` オプションおよび Context Pack v2 の JSON / Markdown アダプター出力を統合（Windows npm 環境下での引数崩れに対する耐性処理を含む）
  - Golden Set (7 Tasks) 自動評価器 `ContextPackV2Evaluator` を新設し、Dev-Harness（`repositoryEval.ts`, `reportBuilder.ts`）に統合
  - Golden Set 実測において、Must-Have Recall **59.5% $\to$ 72.6% (+13.1%向上)**、平均ファイル数 9.6 ファイル、平均トークン数 9,772、圧縮率 68.4% を達成
  - コード規約（最大 300 行 / 30 行 / 複雑度 5 制限）を全モジュールで完全遵守

## [0.8.13] - 2026-09-13
- feat(ir): Phase 7G Task Query / Relevant Subgraph 実装および仕様策定（`docs/architecture/task-relevant-subgraph-query.md`）
  - Task 文字列から Seed Discovery $\to$ Repository Knowledge Graph $\to$ Relation-aware Bounded Traversal $\to$ Relevant Subgraph $\to$ Ranked Relevant Nodes を生成する `QueryRelevantSubgraphUseCase` を実装
  - Task 文字列から明示パス・ファイル名・シンボル識別子・見出しキーワードを段階的に特定する `SeedResolver`、および SQLite Knowledge Store からの高速ノード検索 `findNodes(filter)` を実装
  - リレーションごとの優先度・最大 Fanout・確信度閾値・距離減衰を制御し、無制限探索を防ぐ `RelationTraversalPolicy` を策定（AST/型/DI 等の決定的関係を最優先、10,000 件以上の `CO_CHANGED_WITH` エッジを厳格プルーニング）
  - 優先度キューを用いた Bounded Best-First Traversal により、循環参照や巨大グラフ爆発を防ぎつつ関連サブグラフを抽出する `GraphTraversalEngine` を実装
  - エビデンス品質重み付け（AST/型 1.0、Wiring 0.95、Import 0.85、Git 0.50、Cross-ref 0.60、Fuzzy 0.30）と理由集約（Explanation: `seed:*`, `edge:*`）を伴う `EvidenceQualityScorer` および `RelevantNodeRanker` を実装
  - Gate 0 BLOCKER であった `StructuredKnowledge`（シンボル 2,278 件、ドキュメント節点 836 件）の未連携を `ProductionRepositoryKnowledgeBuilder` に統合・解消し、全 3,829 Nodes / 18,932 Edges（全 9 Relation Type: `contains`, `depends-on`, `references`, `implements`, `extends`, `binds_to`, `injects`, `co-changed-with`, `doc-relation`）の Production IR 基盤を確立
  - `IRInvalidator` をマルチアナライザー（`structured-knowledge` 内のシンボル・節点）対応に拡張し、全 9 種別で **Incremental Refresh == Full Rebuild（Oracle Match PASS、Dangling Edge = 0）** の完全一致を維持
  - 7 カテゴリの代表シナリオを網羅した Golden Set（`evaluation/task-query-golden-set.json`）および自動評価器 `TaskQueryEvaluator` を新設し、Dev-Harness（`repositoryEval.ts`, `reportBuilder.ts`）に統合
  - Baseline Comparison（Candidate Only vs Graph Query）において、**MRR 0.439 $\to$ 0.714 (+62.6%向上)**、**Hit@5 57.1% $\to$ 71.4% (+14.3%向上)** を実証
  - Phase 7B / 7C 追跡 Golden Task において、従来の docs 偏重が完全に解消され、構造リレーション（`injects`, `references` 等）を根拠とした実装 Node が Top 10 中 8 件を占める劇的改善を達成
  - 平均探索時間 **124.4ms**、全 10,424 件の `CO_CHANGED_WITH` エッジのうちフロンティア検討された 643 件すべてを安全にプルーニング（ノイズ混入 0 件）
  - コード規約（最大 300 行 / 30 行 / 複雑度 5 制限）を全モジュールで完全遵守

## [0.8.12] - 2026-09-13
- feat(ir): Phase 7F Git Revision Based Incremental Refresh / Producer-aware Invalidation 実装および仕様策定（`docs/architecture/repository-knowledge-refresh.md`）
  - Git revision の差分（ChangeSet）を起点に、Producer ごとの波及範囲（`FILE_LOCAL`, `DEPENDENT_CLOSURE`, `PRODUCER_FULL`, `FULL_REBUILD`）を安全に決定論的解決し、Full Rebuild を回避して正確な新しい Stable Snapshot を生成する `RefreshRepositoryKnowledgeUseCase` を実装
  - Application 層と Git CLI を隔離する `RepositoryRevisionPort` および `GitCliRevisionAdapter`（`diff --name-status -M`, `status --porcelain`, `rev-parse HEAD`）を実装
  - 前回のグラフ構造から 1-Hop の波及先（Incoming `DEPENDS_ON`, `REFERENCES`, `IMPLEMENTS`, `EXTENDS`）を安全側に探索する `ImpactResolver`、およびコンパイラ設定変更（`tsconfig.json` 等）の検知による自動 Full Fallback を導入
  - 変更・削除・リネーム旧パス由来の事実および再解析対象 Producer のエビデンスを決定論的に除外し、Dangling Edge を 100% 排除する `IRInvalidator` を実装（`typescript-compiler` 等のアナライザー識別子整合性を完全同期）
  - 新旧 Snapshot 間で Node / Edge ID および Snapshot ID の Cross-snapshot 違反を防ぎ、安全に ID リバインドとアトミックマージを行う `IRSnapshotAssembler` を実装
  - 同一リビジョン時の無駄な再解析を排除する `NO_OP` Fast Path（所要時間 < 5ms）、および未コミット変更の混入を防ぐ Dirty Working Tree Policy（`DIRTY_WORKTREE` 拒絶）を導入
  - テスト環境および Fixture による検証を実施し、Scenario A（No Change / NO_OP）、B（Add）、C（Modify）、D（Delete）、E（Rename）の全シナリオで **Incremental Refresh == Full Rebuild（Node / Edge / Evidence / Relation counts 100% 完全一致）** の Correctness Oracle を実証
  - Production 相当の全 8 Producer を一元化する `ProductionRepositoryKnowledgeBuilder` を新設し、テスト・ハーネス間の二重実装を解消
  - Production-equivalent Git Fixture を用いた `ProductionIncrementalRefreshOracle.test.ts` を配備し、全 8 種の Relation Type（`depends-on`, `references`, `implements`, `extends`, `binds_to`, `injects`, `co-changed-with`, `doc-relation`）すべてにおいて **Incremental Refresh == Full Rebuild（Oracle Match PASS、Dangling Edge = 0、Clean Revision での No-op PASS）** を実証
  - 実リポジトリ全域での評価アダプター `RepositoryRefreshEvaluator` および Dev-Harness（`repositoryEval.ts`）を `ProductionRepositoryKnowledgeBuilder` に統一し、全 8 種別 654 Nodes / 15,460 Edges での評価を機械化
  - コード規約（最大 300 行 / 30 行 / 複雑度 5 制限）を全モジュールで完全遵守
- feat(dev-harness): Phase 7E.5 Development Harness / Agent-Neutral Mechanized Workflow 実装および標準化（`docs/development/development-harness.md`）
  - エージェント非依存・決定論的な開発運用ハーネススクリプト群（`scripts/dev-harness/`）を新設し、npm scripts（`dev:phase:start`, `dev:verify`, `dev:verify:fast`, `dev:verify:final`, `dev:eval`, `dev:phase:finish`）として統合
  - プロジェクト標準開発実行規約（`.agents/MECHANIZED_DEVELOPMENT_WORKFLOW.md`）を策定し、Claude / Gemini / Codex / 人間を問わず同一の実行フロー・検査・証跡記録を保証
  - 変更ファイル分類（`changedFiles.ts`）、ピンポイント規約＋コンパイル＋局所テストの高速検査（`verify.ts --mode fast`）、および全域品質ゲート一括検査（`verify.ts --mode final`）を自動化
  - Known Paths Golden Set（`evaluation/repository-known-paths.json`）照合および SQLite Repository Knowledge Store を活用した全域評価（`repositoryEval.ts`）を機械化
  - 機械的集計（Factual）とエージェント・人間による設計判断（BLOCKER / SHOULD FIX / DEFER）の境界を明確に分離したフェーズ完了レポート自動生成（`phaseFinish.ts`, `reportBuilder.ts`）を実現
  - `TypeScriptInheritanceAnalyzer` における `implements` 関係のシンボル Alias 未解決による drop 不具合を解消し、Known Paths Golden Set 3/3 PASS（全 41 件の `implements` 関係を正常検出）を達成
  - コード規約（最大 300 行 / 30 行 / 複雑度 5 制限）を全ハーネススクリプトで完全遵守
- feat(ir): Phase 7E SQLite Repository Knowledge Store / Snapshot Persistence 実装および仕様策定（`docs/architecture/repository-knowledge-store.md`）
  - In-Memory Repository IR を再生成可能な派生インデックスとして高速永続化・復元する `RepositoryKnowledgeStore`（Application Port）および Node.js 22 内蔵 `node:sqlite` を用いた `SqliteRepositoryKnowledgeStore`（Infrastructure Adapter）を実装
  - ゼロ外部依存・ACID 保証・単一ファイル管理（`.codeprep/repository-knowledge.db`）およびテスト用の超高速インメモリモード（`:memory:`）を両立
  - リレーショナル正規化列（`snapshot_id`, `node_id`, `path`, `source_node_id`, `target_node_id`, `relation_type` 等のインデックス列）と拡張属性用 JSON 列を分離設計し、型安全性と将来の拡張性を担保
  - 単一トランザクションによる Atomic Write（失敗時の完全ロールバック保証）および Snapshot / Node / Edge / Evidence の 100% 完全復元（Round-trip Fidelity）を実証
  - ユースケースオーケストレータ `BuildRepositoryKnowledgeUseCase` および世代管理・旧スナップショット CASCADE 削除対応の `RebuildRepositoryKnowledgeUseCase` を新設
  - 実リポジトリ全域を対象とした Production 相当の統合 Smoke テスト（`SqliteRepositoryKnowledgeStoreProductionSmoke.test.ts`）を新設し、全 8 種の Relation Type（`references`, `implements`, `extends`, `binds_to`, `injects`, `depends-on`, `co-changed-with`, `doc-relation`）すべてにおいて Save前 = Load後 の完全一致（15,000 件以上のエッジで欠落ゼロ）を実証
  - `DerivedRelationMapper` における同一ペアのエッジ ID 重複排除処理を実装
  - コード規約（最大 300 行 / 30 行 / 複雑度 5 制限）を完全遵守
- feat(ir): Phase 7D-B Manual Composition / DI Wiring Analysis 実装および仕様策定（`docs/architecture/dependency-wiring-typescript.md`）
  - TypeScript リポジトリを対象に、明示的な `new` 式および Constructor Injection から依存配線関係（`BINDS_TO`, `INJECTS`）を静的解析・IR 統合する `DependencyWiringPort`（Application）および `TypeScriptWiringAdapter`（Infrastructure）を実装
  - Language Intelligence（`LanguageIntelligencePort`）と Wiring Analysis を完全分離し、動的 DI コンテナやフレームワーク依存を排除してゼロ推測・決定論的抽出を実現
  - `TypeScriptAnalysisSession` を導入し、同一セッション内で `ts.Program` / `TypeChecker` を再利用。重複ロードを回避し、Wiring 単体の全域解析時間をわずか 167ms（総合 7.0s）に最適化
  - `WiringRelationMapper` を新設し、抽出された配線事実を確信度 1.0 のエビデンス（`category: 'deterministic-ast'`, `analyzer: 'typescript-manual-composition'`）を持つ `RepositoryEdge` として IR へマッピング
  - CodePrep 自身の実コードによる統合テスト（`SelectionActionHandler.ts` における `WorkspacePathResolver BINDS_TO VSCodeWorkspacePathResolver`、`ClipboardSelectionUseCase INJECTS VSCodeWorkspacePathResolver`）および全域スモークテスト（全 138 件: `BINDS_TO` 51 件、`INJECTS` 87 件、unresolved 0 件）で動作実証
  - God-Class Killer Policy（150行/15行/複雑度5制限）を全 12 モジュールで完全遵守
- feat(ir): Phase 7D-A TypeScript Language Intelligence / Structural Relations 実装および仕様策定（`docs/architecture/language-intelligence-typescript.md`）
  - TypeScript リポジトリを対象に、構文・型定義に基づく言語構造関係（`REFERENCES`, `IMPLEMENTS`, `EXTENDS`）を決定論的に抽出・IR 統合する `LanguageIntelligencePort`（Application）およびインプロセス TypeScript Compiler API による `TypeScriptLanguageAdapter`（Infrastructure）を実装
  - 外部 LSP プロセスデーモンを排除し、Windows Native 環境での最高速・ゼロ外部プロセス依存・高信頼性を確保
  - `import` 文によるシンボル Alias（`SymbolFlags.Alias`）の再帰解決（`getAliasedSymbol`）を導入し、宣言先トップレベルシンボルへの正確な `references` 解決を実現
  - 全件走査による初期 IR 構築爆発を防ぐため、`CALLS`（Call Hierarchy）は Lazy / On-Demand クエリ候補として意図的に見送り（DEFER）を決定
  - `LanguageRelationMapper` を新設し、抽出された言語構造事実を確信度 1.0 の決定論的 AST エビデンス（`category: 'deterministic-ast'`）を持つ `RepositoryEdge` として IR へマッピング
  - CodePrep 自身の実コードによる統合テスト（`VSCodeWorkspacePathResolver IMPLEMENTS WorkspacePathResolver`, `ClipboardSelectionUseCase REFERENCES WorkspacePathResolver`）および実測スモークテスト（5ファイル・53 relations・2.1s）で動作実証
  - God-Class Killer Policy（150行/15行/複雑度5制限）を全 11 モジュールで完全遵守
- feat(ir): Phase 7C Existing Producers → Repository IR Mapping 実装および仕様策定（`docs/architecture/repository-ir-mapping.md`）
  - 既存の分析資産（`RepositoryIndex`, `StructuredKnowledgeIndex`, `DependencyScanner`, `GitCoChange`, `DocGraph`）を `RepositoryIR` グラフへ変換する In-Memory Mapper 群（`RepositoryIndexMapper`, `StructuredKnowledgeMapper`, `DependencyScannerMapper`, `DerivedRelationMapper`）を実装
  - 既存 Producer は一切変更せず、解析手法の精度・限界を忠実に `RepositoryEvidence`（`deterministic-ast`, `regex-pattern`, `git-history`, `rule-derived`）へ記録
  - 複数 Mapper を統合し一貫性のある `RepositoryIR` 集約を構築する純粋オーケストレータ `BuildRepositoryIRUseCase` を新設
  - 決定論的 Node ID（`node:<snapshot>:file:<path>`, `sym:<path>#<kind>:<name>:<line>`, `doc:<path>#L<line>`）および未解決ターゲットのノード捏造防止を保証
  - Directory Proximity の IR 除外判断（クエリ時ヒューリスティック）および SemanticIndex の直接埋め込み見送り（DEFER）方針を明文化
  - 包括的な単体・結合テスト（全 26 テスト PASS）および厳格な 150 行/15 行コード規約を完全遵守
- feat(ir): Phase 7B Repository IR Domain Model 最小実装および仕様策定（`docs/architecture/repository-ir-domain-model.md`）
  - リポジトリの構造と関係を言語非依存・タスク非依存で表現するグラフ中間表現（Repository IR）の Domain Contract を確立
  - コアエンティティ定義: `RepositoryNode`（File, Symbol, DocSection, Config, Test, EntryPoint 等）、`RepositoryEdge`（Contains, Calls, Implements, Extends, BindsTo, Injects, MayDispatchTo 等）、`RepositoryEvidence`（Provenance, Analyzer, Category, Confidence）、`RepositorySnapshot`
  - 事実情報（Fact: 観測された言語/配線構造）と導出関係（Derived: 複数事実の論理合成）を明確に分離し、`derivation.derivedFromEdgeIds` による出所追跡可能性を保証
  - LSP（Language Server Protocol）および DI（Dependency Injection / Framework wiring）を将来の Producer として統合可能な拡張受け口を整備
  - ドメイン不変条件（自己ループ禁止、同一スナップショット境界、ID一意性、確信度範囲等）の実装および包括的単体テスト（17 passed）を配備
- docs(analysis): Phase 7A 既存 Repository 分析能力の棚卸しと Self-Dogfooding 評価完了（`docs/analysis/repository-analysis-inventory.md`）
  - リポジトリ分析機能を「Repository Facts（事実情報）」「Derived Relations（導出関係）」「Task-Specific Projection（一時的射影）」の3層に体系化
  - 既存の分析・インデックス・推薦コンポーネント（Producer）19件を完全網羅した棚卸しテーブルおよび Mermaid パイプライン図を作成
  - 次期 Repository IR (Phase 7B) への再利用性評価、および欠落している構造関係（`CALLS`, `IMPLEMENTS`/`EXTENDS`, `TESTS`, `USES_CONFIG`, `READS/WRITES`）を特定
  - CodePrep CLI（`apps/cli/index.ts`）を用いた Initial Projection 評価（Self-Dogfooding）を実施し、ドキュメント・ログ汚染やキーワード抽出精度の課題、追加発見率（10%）を定量分析
- feat(cli): CLI / Make 経由の Self-Dogfooding 導入（AI エージェント向けリポジトリコンテキスト探索）
  - MCP サーバを介さずに Claude Code などの AI エージェントから CodePrep の Repository Context 機能を直接利用できる CLI Adapter（`apps/cli/`）および `npm run context` スクリプト、`Makefile` ラッパーを追加
  - 共有 Composition Factory（`RepositoryContextContainer`）を抽出し、CLI と MCP 間で同一の Application UseCase グラフ（`PrepareTaskContextUseCase`, `DiscoverEntryPointCandidatesUseCase`, `BuildTaskContextUseCase` 等）を再利用。CLI 専用の分析ロジック複製を完全排除
  - 出力契約として機械可読な JSON 形式（標準）および人間/エージェント直接閲覧用の Markdown 形式（`--format markdown`）をサポート。ログや診断メッセージはすべて `stderr` に分離し、`stdout` の純粋性を保証
  - Windows PowerShell / npm の引数解釈差異（フラグ消費）にも対応した堅牢な引数パーサーを実装
  - `CLAUDE.md` に CodePrep 自身を用いた Self-Dogfooding の利用ガイドラインを配備
- perf(selection): Clipboard Selection 高速化（Fast Path & Targeted Lookup への刷新）
  - `ClipboardSelectionUseCase` による `findFiles('**/*')` の全ファイル走査および各パスごとの総当たり走査（exact/suffix/segment match）を完全撤廃
  - `WorkspacePathResolver`（Application Port）および `VSCodeWorkspacePathResolver`（Infrastructure Adapter）を新設し、DDD境界と依存性注入（DI）を徹底
  - 明示的な相対パスおよび Windows/POSIX 絶対パスを直接存在確認（Direct Lookup）する Fast Path を実装。ドライブレターの大文字小文字差異やパストラバーサル防止にも完全対応
  - Fast Path で未解決のパス（basename / multi-segment）のみピンポイントで検索（`findFiles('**/' + candidate, exclude, 2)`）する Targeted Fallback を導入し、複数候補検出時は勝手な選択を防止
  - `WorkspaceExcludeProvider` を抽出し、`VSCodeWorkspaceRepository` との共通除外ポリシー（`DEFAULT_EXCLUDED_DIR_NAMES`, `SENSITIVE_EXCLUDED_PATTERNS`, `codeprep.exclude`, `.gitignore`）を統一

## [0.8.11] - 2026-09-09
- feat(desktop): Candidate Entry Points のアコーディオン開閉UI対応
  - `CandidateCardList.tsx`: 候補一覧ヘッダー（`CANDIDATE ENTRY POINTS (N)`）をクリックで開閉（折りたたみ/展開）可能にし、画面下部の「Build Context Pack」やプレビュー領域の視認性を劇的に向上
  - 単一カード描画責務を `CandidateCardItem.tsx` に分離し、150行/15行コード規約を厳格に遵守
  - 手動入力欄（Selected / Manual Entry Points）はアコーディオン下部に常時維持し、折りたたみ時も選択状態を素早く確認・編集可能化
- feat(desktop): Context Confidence（確信度サマリー）の日本語化・ユーザーアクション主導UIへの刷新
  - `ConfidenceSummary.tsx`: 英語の内部診断ログ（`Candidate scores are close`, `Structural support is weak` 等）を直感的な日本語タイトルと具体的なアクションガイダンス（例: 「単語一致のみで構造的根拠が弱いため、下の候補一覧から関係するファイルを直接チェックしてください」）に改善
  - Pack Strategy の選択肢説明も分かりやすい日本語（最小構成 / 標準構成 / 広め構成）に整理
  - 内部判定理由の内訳は `<details>` による折りたたみで確認可能にし、不要な画面占有を防止
- docs: Claude Code との連携公式ガイド（`docs/guides/claude-code-integration.md`）を追加
  - MCP（Model Context Protocol）による完全自動連携およびクリップボード連携の2通りの設定手順を網羅

## [0.8.10] - 2026-09-08
- feat(desktop): ノートPC向け画面レイアウト最適化 & アコーディオン・ペイン開閉機能
  - 条件入力部のアコーディオン化:
    - Search files: `SearchFormSection.tsx` を新設し、プリセット・レシピ・gitignore・検索入力エリアをワンクリックで 1 行サマリーへ折りたたみ可能にし、CandidateTree の表示高さを大幅確保
    - Task Context: `TaskContextInputArea.tsx` に折りたたみトグルを新設し、タスク目標バッジを表示しながら候補一覧（EntryPointCandidateList）の表示領域を最大化
  - 右ペイン（OutputPanel）開閉トグル（Hide / Show Output）:
    - `AppShell.tsx` ヘッダーに「▶ Hide Output / ◀ Show Output」ボタンを追加。右ペインを非表示にすることで中央ワークスペースを全幅表示でき、横幅の狭いノートPCでも快適な一覧性を実現
  - ContextPackViewer / OutputPanel のコピー操作性向上:
    - パックプレビュー領域の縦サイズをノートPC向けに拡張（min: 180px, max: 380px）
    - 上部タブ横に常時アクセス可能な「📋 Copy」ボタンを配備し、画面をスクロールせずワンクリックでコピー可能化
  - 既存全機能の完全保持:
    - 左サイドバー（Projects Drawer）、Search files（Preset / Recipe / Query / .gitignore / CandidateTree トークン予算バー・ソート・⭐お気に入り・個別 Pack mode・ファイルビューアモーダル）、Task Context、OutputPanel の全機能を 100% 維持
- feat(desktop): LLM 向け構造化プロンプトヘッダー（LLM Instructions / Context Metadata）の自動付与
  - `TaskContextPromptHeader.ts`: Task Context 出力時に、タスク目標（Goal）、適用戦略（Strategy）、主要エントリーポイント（スコア付き）、関連依存ファイル一覧、LLM 用指示文を自動前置
  - `DesktopSearchPromptHeader.ts`: 通常検索（Search files）出力時に、検索クエリ、プリセット、同梱ファイル一覧、LLM 用指示文を自動前置
- fix(desktop): Candidate Entry Points のチェックボックス幅肥大化不具合を修正
  - `desktop-base.css` の汎用 `input { width: 100% }` がチェックボックスに波及していた問題を修正し、`width: auto; min-width: 14px; flex-shrink: 0;` を明示
  - `CandidateCardList.tsx` および `EntryPointCandidateList.tsx` のチェックボックスに `width/height: 14px`, `flexShrink: 0` を適用し、ファイルパスやスコア情報が潰れずに完全に表示されるよう改善
- feat(desktop): LLM / Context 設定モーダル（SettingsModal）を新設
  - ヘッダー右上および左ツールバー最下部に「⚙ Settings」ボタンを配備
  - Embedding 設定（Ollama エンドポイント、モデル名、Embedding 次元数）および Ollama 接続テスト機能を実装（`llmSettings.ts`, `EmbeddingSection.tsx`）
  - Context パックのデフォルトトークン上限設定を集約
- feat(desktop): Task Context 画面に「Respect .gitignore」チェックボックスを追加
  - デフォルト有効（checked）として配置し、ビルド成果物や機密ファイル（`.env`, `*.key` 等）の自動除外状態を明示
- feat(desktop): アプリ内ヘルプ＆ガイドモーダル（HelpModal）を新設
  - ヘッダー右上および左ツールバーに「❓ Help」ボタンを配備
  - Task Context の 4 ステップ利用手順、ローカル LLM（Ollama）を使った Semantic 検索の始め方、.gitignore と機密保護の仕組みをタブ形式で分かりやすく解説
  - セマンティック設定から Settings モーダルへのダイレクト遷移をサポート
- feat(desktop): WorkspaceStatusHeader の操作性を向上
  - Semantic Index 未構築時に「⚙ Setup Ollama」ボタンを表示し、ワンクリックで設定可能化
  - 全インデックスを一括更新する「Sync / Refresh」ボタンをステータスバーにも配置
- docs: [`docs/guides/task-context-guide.md`](file:///D:/git/codeprep/docs/guides/task-context-guide.md) を作成
  - Task Context の概念、LLM プロンプト生成の流れ、ローカル Semantic 検索のセットアップ手順を網羅した公式ガイドを配備

## [0.8.9] - 2026-09-07
- feat: `.gitignore` 除外機能の全面対応およびデフォルト除外・機密ファイル保護の強化
  - `GitignoreMatcher`（`src/shared/filesystem/GitignoreMatcher.ts`）の実装: ディレクトリ指定（`venv/`）、ルート相対指定（`/build`）、ワイルドカード（`*`, `**`）、否定パターン（`!data/.gitkeep`）の解釈と、ディレクトリ走査時の早期プルーニング（不要サブディレクトリの再帰走査スキップ）を実現
  - 共通デフォルト除外（`DEFAULT_EXCLUDED_PATTERNS`, `DEFAULT_EXCLUDED_DIR_NAMES`）を策定: `.git`, `node_modules`, `dist`, `out`, `.next`, `build`, `.venv`, `venv`, `coverage`, `.mypy_cache`, `.pytest_cache`, `.ruff_cache`, `.turbo`, `.nuxt`, `.cache` などを自動除外
  - 機密ファイル自動除外（`SENSITIVE_EXCLUDED_PATTERNS`）の実装: `.env`, `.env.local`, `.env.production`, `.env.development`, `.env.test`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`, `id_ed25519` を built-in で自動除外。一方で `.env.example`, `.env.sample`, `.env.template` は確実に保護・維持
  - Ignore 変更時の Index lifecycle 検証: `GitignoreIndexLifecycle.test.ts` を配備。`.gitignore` に対象ファイルが追加された場合に Repository / Structured / Semantic の 3 つすべての Index から即時除去され（特に Semantic Index に過去の embedding が残らない）、除外解除時には 3 つすべてに完全復帰することを実証
  - Parity Test（`ScannerExclusionParity.test.ts`）の追加: 同一 fixture 上で `ProjectFileTree`, `ProjectScannerClient`, `VSCodeWorkspaceRepository` の included/excluded 結果が完全一致することを検証
  - `ProjectFileTree.ts`（MCP ファイル一覧）および `ProjectScannerClient.ts`（リポジトリインデックス生成）を刷新: 探索・インデックス作成時に `.gitignore` を自動読み込みし、LLM コンテキストへのライブラリコード混入を防止
  - VSCode 拡張機能の設定項目 `codeprep.useGitignore`（デフォルト: `true`）を追加: `TreeConfigLoader.ts` および `VSCodeWorkspaceRepository.ts` を通じてツリービューおよびファイル検索除外（`DEFAULT_GLOBS` 含む）へシームレスに反映
  - 全品質ゲート（`npm run check`, `npm run desktop:test`, `npm run mcp:test`）を 100% 通過（BLOCKER = 0）
- feat: Phase 6E Project KAIROS × Sonnet Repository Exploration Compression — 外部大規模リポジトリ（`project-kairos`）において、強力なモデル（Claude Code Sonnet）を対象に CodePrep MCP の探索圧縮効果を A/B 実証
- feat: Search/Grep コールを 34 → 10（**-70.6% 削減**）、総ツールコールを 90 → 39（**-56.7% 削減**）、手動ドキュメント閲覧を 8 → 3（**-62.5% 削減**）、キャッシュトークンを 6.33M → 2.56M（**-59.5% 削減**）、総コストを $2.27 → $1.04（**-54.3% 削減・半減以下**）達成
- feat: 探索を大幅削減しながらも、Gold Facts 品質スコアが 55 点 → **70 点（+27.3% 向上）** へ伸長し、難関である Signal Check の形骸化トラップ（Gold 6）やレガシースクリプト（Gold 9）の特定を実証
- docs: [`docs/evaluations/phase-6e-kairos-sonnet-exploration.md`](file:///D:/git/codeprep/docs/evaluations/phase-6e-kairos-sonnet-exploration.md) を生成 — 全探索指標、品質スコア内訳、二重系統/MMTW/実弾手動運用の所見、H1〜H4全仮説検証結果を記録
- feat: Phase 6D Zero-LLM Fast Path & Context Delivery Optimization — Generative LLM を CodePrep 内部に追加せず（Zero-LLM 原則）、2-step MCP の Handshake 遅延および Post-pack Duplicate Read を削減する One-Shot ツール `codeprep_prepare_context` を実装

- feat: Gate 0 原因分解解析（`evaluation/agent-context/analyzeGate0.ts`）により、エージェント思考・ToolSearch に伴う Handshake 遅延（10.8s〜13.2s）と重複手動Read（2〜4件）の定量的実態を解明
- feat: `AutoPackDecision` および `PrepareTaskContextUseCase` を Clean Architecture / DDD で設計 — HIGH confidence 時は `AUTO_FAST_PACK`（完全展開済みヘッダー付与、`requiresSelection: false`）、MEDIUM/LOW 時は `MANUAL_SELECTION_REQUIRED`（候補・証拠のみ返却、`requiresSelection: true`）
- feat: ディレクトリ分散（`dirSpread > 1`）やスコア僅差を厳格に除外することで、False HIGH 0件（安全性 100%）を担保
- feat: 外部 MCP Client 向けに新ツール `codeprep_prepare_context` を公開し、既存 3 MCP ツールとの完全な下位互換性を維持
- test: `prepareContextTool.test.ts` および `McpIntegration.e2e.test.ts` を拡充、実 Agent (Haiku) による再評価 4 タスクで品質ゲート 100% 通過を実証
- docs: [`reports/phase-6d-zero-llm-fast-path-report.md`](file:///D:/git/codeprep/reports/phase-6d-zero-llm-fast-path-report.md) を生成 — Gate 0 解析、One-Shot 設計、False HIGH 安全性、Haiku 再評価結果、4層品質ゲート自己評価を記録
- feat: Phase 6C Haiku + CodePrep Context Efficiency Evaluation — 小型・低コスト外部 LLM（Claude Code Haiku: `claude-haiku-4-5-20251001`）による 6 タスク（12 トライアル）の A/B 比較評価を完走

- feat: 手動ファイル閲覧総数を 48 → 24 ファイル（**-50.0% 削減・完全半減**）、総所要時間を 892.6s → 708.5s（**-20.6% 短縮**）、総コストを $1.280 → $1.091（**-14.8% 削減**）、キャッシュ読み込みトークンを 6.99M → 4.82M（**-31.0% 削減**）達成
- feat: 複数レイヤー変更や未知語彙タスクにおいて小型モデル特有の「探索暴走（Exploration Cascade）」を CodePrep の構造化コンテキスト供給により完全に抑止し、全 12 トライアルで Quality Gate Pass 率 100% を実証
- feat: 評価ハーネス（`claudeTrialRunner.ts`, `parseClaudeTrace.ts`, `runHaikuEvaluation.ts`）を配備し、セッション完全隔離・パイプライン stdin・失敗分類分離（ENTRY_POINT_MISS / CONTEXT_GAP / MODEL_REASONING_LIMIT）を実装
- docs: [`reports/phase-6c-haiku-evaluation.md`](file:///D:/git/codeprep/reports/phase-6c-haiku-evaluation.md) を生成 — 目的、実験条件、サマリー表、カテゴリ別分析、失敗分類、LLM Residual、決定的改善機会（One-Shot Auto-Pack 等）を記録
- feat: Phase 6B Desktop Context Workflow — Task入力から候補探索・Structural Evidence・Context Confidence・Human Multi-select・Adaptive Pack生成・Manifest/Context Preview・Copyまでを一連の操作として完結する Desktop UI パイプラインを実装
- feat: Desktop と MCP で同一の Application UseCases（`BuildTaskContextUseCase`, `DiscoverEntryPointCandidatesUseCase`, `ContextConfidenceEvaluator`, `AdaptiveContextStrategy`）を共有し、UI独自探索ロジックやMCP loopbackを完全排除
- feat: Desktop UI コンポーネント群（`WorkspaceStatusHeader`, `TaskInputArea`, `ConfidenceSummary`, `CandidateCardList`, `ContextPackViewer`）を整備し、Discovery/Supportスコアの分離表示、Structural Evidenceの折りたたみ、大文字ステータスとDEGRADED警告、Ctrl+Enter誤実行防止を実装
- test: Desktop と MCP の同一結果を検証する Parity テスト（`DesktopMcpParity.test.ts`）および Task入力からCopyまでの一連操作を検証する E2E テスト（`TaskContextWorkflow.e2e.test.tsx`）を配備
- docs: [`reports/phase-6b-desktop-context-workflow-report.md`](file:///D:/git/codeprep/reports/phase-6b-desktop-context-workflow-report.md) を生成 — アーキテクチャ、UI構成、Parity検証、E2Eおよび手動UXウォークスルー観察結果を記録
- feat: Phase 6A Context Confidence & Adaptive Pack Support — 探索結果と Native Evidence の収束度から作業開始地点の確からしさを評価する決定論的 `ContextConfidenceEvaluator`（Zero Generative LLM）を実装
- feat: Adaptive Pack 戦略（HIGH: Fast Pack 2-4ファイル / MEDIUM: Standard Pack 4-8ファイル / LOW: Expanded Pack 8-15ファイル）を実装し、コンテキストの過不足を自動最適化（明示的 override もサポート）
- feat: MCP ツール `codeprep_discover_entry_points` に `confidence` / `suggestedPackStrategy` を追加し、`codeprep_build_context_pack` に `strategy` パラメータを追加
- feat: Desktop UI に `ConfidenceBadge` および Strategy セレクター（Auto / Fast / Standard / Expanded）を追加、ユーザーの Human Selection を最優先維持
- feat: Phase 5B 実トレース（全8タスク）を用いたオフラインシミュレーション（`scripts/simulate-phase5b-confidence.ts`）を実施し、不確実タスクにおける False HIGH 0件 (0/8, 0.0%) を実証
- feat: 外部 Consumer として Claude Code Haiku (`claude-haiku-4-5-20251001`) の第一級サポートを追加（`scripts/claude-haiku.ts` / `.mjs`、`npm run claude:haiku`、`CLAUDE.md`）
- docs: [`reports/phase-6a-context-confidence-report.md`](file:///D:/git/codeprep/reports/phase-6a-context-confidence-report.md) を生成 — 決定論的信頼度モデル、適応パック仕様、シミュレーション結果、品質ゲート通過を記録
- feat: Phase 5B Real Agent A/B Evaluation (Cost Correction & Full Run) — 評価モデルを高コストな GPT-5.6 Sol から **GPT-5.6 Luna (high reasoning effort)** へ切り替え、8 タスク（計16 trials）のプライマリ評価を完走
- docs: 従来の GPT-5.6 Sol による予備試行データを `PRELIMINARY / EXCLUDED_FROM_PRIMARY_ANALYSIS` として隔離・マークし、[`reports/phase-5b-preliminary-sol.md`](file:///D:/git/codeprep/reports/phase-5b-preliminary-sol.md) に記録
- feat: ポーリングループ（Schedule/Get-Process）を完全撤廃し、1試行完了ごとの即時ディスク永続化、4タスク中間チェックポイント算出、および Reactive Wakeup 運用へ刷新
- feat: [`reports/phase-5b-agent-evaluation.md`](file:///D:/git/codeprep/reports/phase-5b-agent-evaluation.md) を生成 — エントリポイント特定率が Baseline (62.5%) に対し CodePrep は **100% (8/8)** を達成、大規模探索タスク（TASK-01, 05, 07）で初動探索が 27〜67% 削減、品質ゲート通過率 88% (7/8) を実証
- docs: confirm order/refund workflow exists only in MCP synthetic fixtures; no production settlement service found
- test: cover DocGraphClient fallback when the external docgraph command is unavailable
- docs: MCP Context Pack の tokenLimit 既定値 40000 と最小値 1000 を実装仕様に同期して明記
- feat: `ContextBudget` にシステムトークン用の予約枠を追加し、推定トークンとの合計で予算内判定を行うよう対応
- test: candidate supportScore がカテゴリ上限到達時に maxCategoryScore で打ち止めになる境界テストを追加
- feat: MCP Tool Surface & External Agent Integration (Phase 5A) を実装 — Claude / Coding Agent / 外部 MCP Client から CodePrep の候補探索・Native Evidence・Context Pack パイプラインを利用可能な stdio transport MCP サーバー（`@modelcontextprotocol/sdk`）を構築
- feat: `codeprep_workspace_status` ツールを実装 — Workspace バインド状態、Repository / Knowledge / Semantic 各インデックスの準備状態（ready/missing/degraded/error）および診断情報を取得
- feat: `codeprep_discover_entry_points` ツールを実装 — タスク指示文からの決定論的・セマンティック候補探索および Native Structural Evidence（依存関係・テスト・共変更など）が付与された候補一覧を提供（Embedding未接続時は degraded 診断を付与し deterministic 継続）
- feat: `codeprep_build_context_pack` ツールを実装 — Caller / Human が選択した Entry Points を明示入力として受け取り、トークン予算有界な Context Pack（Manifest + フォーマット済みコード）を生成
- feat: Path Security（ディレクトリ脱出防止・絶対パス拒絶・`fs.realpath` による symlink/junction 実体境界検証）および Read-Only 実行境界を徹底
- feat: Production Launch Bundle (`npm run mcp:build` / `dist-mcp/index.js`) を整備し、JSON-RPC プロトコルへの余分な出力ゼロ（0 byte stdout contamination）を実証
- fix: Windows 環境において `RipgrepClient` が stdin 入力待ちでハングする現象を防止するため、`spawn` オプションに `stdio: ['ignore', 'pipe', 'pipe']` を明示指定
- feat: `docs/mcp.md` ドキュメントを追加し、Claude Desktop や MCP クライアントとの接続設定・Tool 仕様・Production Launch コマンドを解説
- feat: `npm run mcp`, `npm run mcp:build`, `npm run mcp:test` スクリプトを追加
- feat: Native Context Evidence & Candidate Quality (Phase 4) を実装 — 外部 CLI 依存（RepoScout/WSL）を排し、CodePrep 内部の構造情報（Dependency, Related Test, Git Co-change, Directory Proximity, Markdown Link, Symbol Support）を用いて「なぜこの Candidate を見るべきか」の客観的 Evidence を付与
- feat: `CandidateEvidence` / `CandidateEvidenceBundle` / `EnrichedEntryPointCandidate` ドメインモデルおよび決定論的 `supportScore`（重みテーブル・カテゴリ別Cap・最大100点）計算ロジックを実装
- feat: `CollectCandidateEvidenceUseCase` / `EnrichEntryPointCandidatesUseCase` を実装 — Top-N 候補に対する限定深掘り、重複排除・決定論的ソート、および障害時の Graceful Degradation（スコア維持・候補温存）
- feat: `expandContextFromEvidence` による Evidence 起点の関連コンテキスト展開ヘルパーを実装し、既存 Context Pack パイプライン（Role分類・Budget管理）へ接続
- feat: Context Manifest (Markdown) 出力に `## Candidate Evidence` セクションを追加し、LLM 向けに客観的根拠を提示
- feat: CodePrep Desktop UI に `Support: X pts` バッジおよび折りたたみ可能な Structural Evidence 詳細表示を統合
- refactor: `useDesktopWorkspace.ts` (478行) を状態管理・アクション群（`workspaceState`, `workspaceDocGraph`, `workspacePresets`, `workspaceProjectActions`, `workspaceTaskActions`）にモジュール分割し、規約（150行/15行）に適合
- feat: Real Embedding Calibration & Evaluation (Phase 3C-EVAL) — 実ローカル Ollama (`nomic-embed-text`) と実 CodePrep リポジトリを用いた 20問の Golden Set による Semantic Search 評価・較正ハーネス (`npm run eval:semantic`) を実装
- feat: `EntryPointCandidateScorer` および `DiscoverEntryPointCandidatesUseCase` に `customWeights` パラメータを追加し、外部からのスコア重み動的較正に対応
- refactor: `scripts/check-standards.ts` の `git status` パースを修正し、変更ファイルの正確な規約チェックに対応
- feat: Semantic Index / Semantic Entry Point Candidate Source (Phase 3C) を実装 — Structured Knowledge Index の意味単位に Embedding を付与し、自然言語 Task からの類似度検索（Cosine Similarity）による Entry Point 候補抽出を統合
- feat: `EmbeddingVector` ドメインモデルを `Float32Array` として定義し、バリデーションおよび決定論的 Cosine Similarity 計算（次元不一致例外・ゼロベクトル対応）を実装
- feat: `HttpEmbeddingAdapter` を実装 — Production runtime 用の実 EmbeddingPort Adapter（ローカル優先・設定注入・Ollama/HTTP API 連携）
- feat: `JsonSemanticIndexStore` にて `Float32Array` ↔ `number[]` の明示的シリアライズ/デシリアライズおよび Load境界での NaN/Infinity/次元不一致の厳格バリデーションを実装
- test: Persistence round-trip（Save → Load → Search の結果同一性）および異常値拒否テストを追加
- feat: `SemanticIndexEntry` / `SemanticIndex` ドメインモデルおよび決定論的ソート・バージョン（schemaVersion=1）管理
- feat: `EmbeddingTextBuilder` を実装 — Markdown見出しパス、シンボル情報、JSDoc/コメント、コード断片を決定論的テキストへフォーマット
- feat: `BuildSemanticIndexUseCase` / `RefreshSemanticIndexUseCase` / `SemanticSearchUseCase` を実装 — Structured Knowledge の差分更新と連携した増分 Embedding 生成・セマンティック類似度検索
- feat: `SemanticEntryPointCandidateSource` を実装 — Task 類似度検索による Entry Point 候補（reason: 'semanticMatch'）の生成とファイル単位集約（max score）
- feat: CodePrep Desktop UI に「Semantic: READY」サブステータス表示を統合し、Provider unavailable 時の Graceful Degradation（Semantic = DEGRADED かつ deterministic 継続）を実現
- test: 実 `HttpEmbeddingAdapter` とローカル HTTP サーバーを用いた 15問の Golden Set 再評価（Deterministic Only: Top5=93.3%, Recall@10=66.7% → Hybrid: Top5=100.0%, Recall@10=93.3%）を追加
- feat: Markdown Section / Code Symbol Index (Phase 3B) を実装 — リポジトリ内コンテンツを意味単位（Markdown 見出しセクションおよび TypeScript/JavaScript コードシンボル）へ構造化した `StructuredKnowledgeIndex` 基盤を構築
- feat: `MarkdownSectionEntry` / `CodeSymbolEntry` / `StructuredKnowledgeIndex` ドメインモデルおよび決定論的 `entryId` 生成・ソート・バージョン（schemaVersion=1）管理
- feat: `MarkdownSectionExtractor` を実装 — コードフェンス状態管理・見出しスタック追跡・root content 抽出による Markdown セクション抽出
- feat: `TypeScriptSymbolExtractor` を実装 — TypeScript Compiler API を利用した クラス・インターフェース・関数・アロー関数・メソッド・型エイリアス・列挙型・定数・JSDoc コメントの抽出
- feat: `BuildStructuredKnowledgeIndexUseCase` / `RefreshStructuredKnowledgeIndexUseCase` を実装 — Phase 3A の `RepositoryIndexChangeSet` と連携し、unchanged ファイルの再パースを完全抑止する増分更新および障害復旧
- feat: `JsonStructuredKnowledgeIndexStore` / `NodeFsKnowledgeFileReader` を実装 — Atomic Write（一時ファイル+rename）による JSON 保存
- test: 初期構築・無変更増分・1ファイル変更・1ファイル削除・ストア破損リカバリの E2E ライフサイクルテストを追加
- feat: Workspace Repository Index Foundation (Phase 3A) を実装 — Workspace 単位のリポジトリインデックス基盤、増分更新、差分変更セット（added/modified/deleted/unchanged）を構築
- feat: `RepositoryIndex` / `RepositoryIndexEntry` / `RepositoryIndexMetadata` ドメインモデルおよび決定論的ソート・バージョン（schemaVersion=1）管理
- feat: `FileKindClassifier` を追加 — code, document, config, test, other の軽量ファイル種別自動分類
- feat: `BuildRepositoryIndexUseCase` / `RefreshRepositoryIndexUseCase` / `IndexEntryComparator` を追加 — ファイル変更のみ再ハッシュ化する増分更新最適化および破損/スキーマ不一致時の安全な再構築
- feat: `JsonRepositoryIndexStore` / `NodeCryptoFingerprintClient` / `ProjectScannerClient` を実装 — AppData 領域への Atomic Write（一時ファイル+rename）による安全な保存
- feat: CodePrep Desktop UI に「Repository Index」状態表示（READY/UPDATING/DEGRADED/NOT_INDEXED、総ファイル数、Refreshボタン）を統合
- test: E2E ライフサイクルテスト（初回構築・増分更新・修正検知・追加検知・削除検知・Workspace隔離）を追加
- feat: Task-driven Context Pack Phase 2 (Entry Point Candidate Discovery) を実装 — 自然言語 Task からリポジトリ内の Entry Point 候補を決定論的・説明可能な方法で抽出し、スコアリング・ランキング付きで提示する機能を追加
- feat: `TaskSearchTermExtractor` を追加 — Task 文字列から引用符句、コード識別子、英単語、日本語（漢字・カタカナ語）を決定論的に抽出し、ストップワードを除外
- feat: Entry Point 候補ソース群（`FilenameAndPathCandidateSource`, `TextCandidateSource`, `HeadingCandidateSource`, `SymbolCandidateSource`）を実装
- feat: `DiscoverEntryPointCandidatesUseCase` を追加 — 複数ソースからの候補探索、マージ、決定論的スコアリング（完全一致・部分一致・シンボル・見出し・テキスト一致）およびランキング付け
- feat: CodePrep Desktop UI に「Find Entry Points」機能を追加 — 候補一覧（スコア・理由バッジ・相対パス）の表示、チェックボックス選択、手動入力との併用に対応
- refactor: `DesktopHandlers.ts` の責任分離を行い、`DesktopAnalysisHandlers.ts` を新規抽出して 150行/15行のコーディング規約を遵守
- refactor: `apps/desktop/testUtils/mockDesktopApi.ts` を作成し、複数テストに散らばっていた `DesktopApi` モック定義を集約共通化
- chore: 変更ファイルのみを局所検査する `lint:standards:changed` および `lint:standards:file` スクリプトを追加
- docs: インターフェース変更時の一括同期プロトコルおよびメソッド長10行セーフティマージンを開発規約・実行契約書に追加
- feat: Task-driven Context Pack (Phase 1) を実装 — 自然言語 Task と明示 Entry Point から関連ファイル群を探索し、Role分類・優先順位付けされた Context Manifest (Markdown) を生成
- feat: `ContextRole` (target, repositoryRule, test, specification, dependency, supporting) と優先順位ソート・Budget 配分モデルを定義
- feat: `BuildTaskContextUseCase` を追加 — 探索・Role分類・重複排除・決定論的ソートを行い `ContextManifest` を構築
- feat: `formatContextManifest` による LLM 向け構造化 Markdown Context Manifest 出力フォーマッタを追加
- feat: CodePrep Desktop UI に「Task Context」モードを追加 — Task / Entry Point 入力および Context Pack 解析・出力を統合
- docs: `docs` 配下の過去の設計・マイルストーン・計画書を `docs/archive/` に退避し、AIコンテキスト汚染を防止
- docs: Gemini (Antigravity Agent) 向け実行契約書 (`GEMINI_EXECUTION_CONTRACT.md`, `GEMINI_EXECUTION_WORKFLOW.md`) を策定・参照連動
- docs: タスク作業完了時の `CHANGELOG.md` 記録およびピンポイントテスト優先（開発中）＋完了時一括品質ゲートの規約化
- chore: ピンポイント単体テスト実行用スクリプト (`test:file`, `test:changed`) を `package.json` に追加
- refactor: Repository Context 関連責務を整理し、Desktop UI 固有責務と再利用可能な Repository Context 機能 (`src/features/repository-context`) に分離

## [0.8.8] - 2026-08-05
- feat: CodePrep Desktop 版に「Save output」機能を追加 — 生成されたコンテキストをローカルファイル (Markdown / XML / JSON) として安全に保存可能に対応

## [0.8.7] - 2026-07-16
- docs: Desktop Windows executable releases now use `desktop-v*` tags and are uploaded from `dist-desktop/`
- docs: VSIX releases remain in the existing `v*` tag history; no further VSIX updates are planned

## [0.8.6] - 2026-07-16
- feat: DocGraph によるドキュメント関連度分析と Suggested 提案機能を追加
- feat: 設定に `Include related docs (DocGraph)` チェックボックスを追加し、手動チェックの連動に対応
- feat: docgraph 実行バイナリのパス解決（環境変数 `CODEPREP_DOCGRAPH_PATH`、アプリ同席 `docgraph.exe`、システム PATH）に対応
- fix: `CandidateTree.tsx` のアロー関数の閉じ忘れ括弧による構文エラーを修正
- chore: TypeScript の型定義（`WorkspaceState`, `CandidateTreeNode`, `FileScorer`）のエラーをすべて解消

## [0.8.5] - 2026-05-26
- feat: クリップボード監視の停止（クリップボード監視OFF機能）を追加 — UseCase 側で通知をガードし、完全に通知を停止できる設定に対応
- fix: ファイル件数表示のズレを修正 — 実処理結果を基に表示件数を算出するように変更
- fix: `PatchUseCase` の重複実装を削除し単一実装に統合（パース/プレビュー/適用ワークフローを安定化）
- test: `PatchUseCase` のユニットテストを追加/修正し通過確認（3 tests passed）
- security: パストラバーサル脆弱性を修正（`PatchUseCase` — OWASP A01）
- security: ReDoS 脆弱性を修正（`ExcludePattern`, `SelectionActionHandler` — OWASP A03）
- security: npm 依存チェーン脆弱性を解消（`diff`, `serialize-javascript` — OWASP A06）
- chore: デバッグログ（`console.log` / `console.debug`）を削除
- chore: `any` 型を排除し型安全性を強化（`treeGenerator`, `OutputCommands`, `i18n`）
- chore: `scratch/` を `.gitignore` に追加


## [0.8.2] - 2026-05-14
- chore: Bump version to 0.8.2
- feat: Add `Generate Directory Structure` command and `codeprep.generateStructure` button
- ux: Add "Clear Prompt" option to prompt selection (clears currently selected prompt)

## [0.7.5] - 2026-05-13
- feat: Add `Select Directories Only` action to selection menu (select parent directories only)
- feat: `codeprep.hideExcludedDirectories` setting — hide excluded dirs in file tree using `codeprep.exclude` and workspace `.gitignore`
- chore: Swap `gitMenu` and `applyAllPatches` order in view title bar
- docs: i18n and README updates for the new features

## [0.7.4] - 2026-05-13
- feat: Add `codeprep.hideExcludedDirectories` setting to hide excluded directories in the file tree
- feat: `FileTreeProvider` hides directories based on `codeprep.exclude` and workspace `.gitignore` when the setting is enabled
- fix: `VSCodeWorkspaceRepository` now respects `.gitignore` when collecting workspace files (prevents `.vscode-test` from being selected)
- test: Add unit tests for `.gitignore` handling and tree hiding behavior

## [0.7.3] - (previous)
- Initial release notes placeholder

## [0.8.0] - 2026-05-13
- chore: Bump version to 0.8.0
- docs: Update CHANGELOG for 0.8.0 release
- build: Package VSIX for 0.8.0
 - feat: Full i18n (NLS) conversion for user-facing strings
 - feat: Add context-menu commands to copy file paths (`codeprep.copyPathRelative`, `codeprep.copyPathAbsolute`)
 - feat: Use icons for copy actions and show hover/tooltips instead of long titles
 - feat: File tree improvements: respect `.gitignore`, hide excluded directories, single-click to open files
 - fix: Prevent `.gitignore`-excluded folders (e.g. `.vscode-test`) from being selected
 - fix: Make i18n helper robust (lazy-load `vscode.l10n`), replace dynamic requires with static imports where needed
 - test: Update tests and ensure full unit test suite passes
 - chore: Generated `codeprep-vscode-0.8.0.vsix`

## [0.8.1] - 2026-05-13
- fix: 全ユーザー向け文字列を追加で日本語化（QuickPick、設定、コマンドタイトルなどの未翻訳箇所を補完）
- feat: 拡張子で選択 (正規表現対応) を追加 — カンマ区切りで複数の正規表現を指定可能
- feat: 右クリックメニューでのパスコピーなどの微修正とi18nキーの同期
- test: 単体テスト（Vitest）全 198 テストを確認済み
