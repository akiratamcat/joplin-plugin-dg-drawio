# Joplin plugin dg-drawio（GUI で作図するプラグイン）の資料

- 状態: 要件の整理と描画エンジンの選定を完了。**描画エンジンは draw.io に決定**（2026-12-04、オーナー）。V-01（Joplin のダイアログの中で同梱の draw.io が動くか）は**合格**（2026-12-04、[V-01.ja.md](./verification/V-01.ja.md)）。V-02（外部と通信しないか）も**合格**（2026-12-04、実際の外部通信 0 件。[V-02.ja.md](./verification/V-02.ja.md)）。V-03（ノートのコードブロックの SVG の表示）は準備済みで、Joplin での手動確認待ち（[V-03.ja.md](./verification/V-03.ja.md)）
- 最終更新日: 2026-12-04
- 関連リンク:
  - 関連する案件: joplin-plugin-diagram-chart（コードブロックを図として表示するプラグイン。Joplin のビューアの制約やエクスポート対応の知見を共有する）。資料は joplin-work リポジトリ（ローカル）の `joplin-plugin-diagram-chart` ブランチにある
  - 基準プラグイン dg-plantuml（GitHub）: <https://github.com/akiratamcat/joplin-plugin-dg-plantuml>

## 概要

Joplin で、draw.io のように GUI 操作でダイアグラムを描けるプラグインを新しく作ります。既存の Joplin 用 draw.io プラグイン（marc0l92/joplin-plugin-drawio）は、draw.io を同梱せず `https://embed.diagrams.net/` から読み込むため、オフラインでは作成・編集ができません。また、2023-03 以降は更新がなく、作者はサポートを終了しています。

## フォルダの構成

成果物は、種類ごとに次のフォルダに分けて置く（2026-12-04 に決めた）。

```text
joplin-plugin-dg-drawio/
├─ README.md            リポジトリの案内（公開用。英語、続けて日本語）
├─ LICENSE              MIT
├─ docs/                文書
│   ├─ README.ja.md     この文書。資料の案内と案件の状況
│   ├─ study/           開発前の調査と選定（要件、描画エンジンの選定）
│   ├─ verification/    検証（V-01、V-02 …）の手順と結果。1 つの検証に 1 つの文書
│   └─ design/          製品の設計（これから書く）
├─ spike/               試作のコード。検証ごとにフォルダを分ける（v01 は V-01 と V-02、v03 は V-03 で使う）
├─ evidence/            手動確認の証拠（ログ、スクリーンショット、書き出したファイル）。検証ごとにフォルダを分ける（V-01、V-02、V-02-offline）
├─ src/                 製品のコード（開発を始めるときに作る）
└─ tests/               製品の試験（開発を始めるときに作る）
```

- 文書は日本語で書き、ファイル名を `*.ja.md` にする。公開用の文書（README、CONTRIBUTING、SECURITY、CHANGELOG など）は、英語、続けて日本語の順に書く
- `evidence/` は Git に入れない（PC にだけ置く。ログに PC のパスやインストール済みのプラグインの一覧が入るため。2026-12-04 のオーナーの判断）。文書の中の `evidence/` へのリンクは、GitHub では開けない
- 取り込んだ draw.io（`spike/v01/plugin/drawio/`、147 MB）と、その元のファイル（`spike/v01/vendor-download/`）、試験の出力（`spike/v01/test-output/`）はコミットしない。`spike/v01/tools/import-drawio.sh` で作り直せる

経緯: 資料は別のワークスペースで作成し、2026-12-04 に joplin-work リポジトリ（ローカル）の `joplin-work-draw-diagram/` に移して、V-01 と V-02 の試作を行った。描画エンジンが決まったので、同日、このリポジトリを作って全部を移した。joplin-work での履歴は、joplin-work の master のコミット 8bd55ba〜ee78385 にある。

## 文書

| 文書 | 内容 |
| --- | --- |
| [study/01_requirements.ja.md](./study/01_requirements.ja.md) | 要件の整理。機能要件・非機能要件、Joplin 側の制約、要件の見直し案、評価の観点と重み。N-02（外部と通信しない）の定義と目的を含む |
| [study/02_engine-selection.ja.md](./study/02_engine-selection.ja.md) | 描画エンジンの調査と選定。類似事例（2.1 に Freehand Drawing の画面処理の調査）、6 つの候補の比較と重み付き評価、保存方式（方式 B を採用）、採用構成、要検証の事項（7 章に V-01〜V-06） |
| [verification/V-01.ja.md](./verification/V-01.ja.md) | V-01 の試作。同梱の draw.io（v32.8.0）を Joplin のダイアログで動かすプラグイン（`spike/v01/`）、draw.io の取り込みスクリプト、事前確認（Playwright）の結果、Joplin での手動確認の手順と結果 |
| [verification/V-02.ja.md](./verification/V-02.ja.md) | V-02（外部と通信しないこと）の確認。iframe の中の記録スクリプトと、Joplin の外からの記録（Chrome DevTools Protocol）の 2 段構え、事前確認の結果、手動確認の手順と結果、外部へ出ようとする経路（R-1〜R-7）、ネットワークを切った状態での確認 |
| [verification/V-03.ja.md](./verification/V-03.ja.md) | V-03（ノートのコードブロックに入れた SVG の表示）の確認。Markdown-it の content script で SVG をサニタイズして書き込む方式、サニタイズの 2 つのモード（fo / nofo）、見本の図、事前確認の結果（DOMPurify の設定で見つけた 3 つの点）、Joplin での手動確認の手順 |

## 判断（現時点）

- 描画エンジン: **draw.io（jgraph/drawio の webapp、Apache-2.0）を同梱する。2026-12-04 にオーナーが決定**（V-01・V-02 の試作がどちらも合格したため）。AntV X6 v3（MIT）は、draw.io で解決できない問題が出たときの代替案として残す
- 保存方式: ノート本文の fenced code block に、draw.io の XML を埋め込んだ SVG（xmlsvg）を入れる（方式 B）
- 外部との通信: アプリケーション（Joplin 本体＋本プラグイン）の外側にあるサーバーやサービスには、自前サーバーや localhost も含めて依存しない。draw.io の資産は固定バージョンを取り込み、ビルド時も外部から取得しない
- 画面処理: ダイアログの全画面化、ボタンの出し方、閉じる前の確認、自動保存、編集ボタンの付け方は、Freehand Drawing（MIT）のやり方を参考にする（02 の 2.1）

## リスク・未解決事項

- ~~同梱した draw.io を Joplin のダイアログの webview の中で動かせるか（02 の V-01）~~ → 2026-12-04 に試作で確認し、動いた
- draw.io をローカルに同梱して embed で使うのは、公式のサポート外
- Rich Text エディタで編集したときに、fenced code block の info 文字列（`id=...`）や SVG のテキストが保たれるか（V-03）
- サニタイズで `<foreignObject>` を許可するかどうか（セキュリティと表示品質の兼ね合い。V-03）
- 配布サイズ（V-04。取り込んだままの draw.io は 147 MB）
- 外部へ出ようとする経路（R-1〜R-7）を、製品でどう無効にするか（V-02.ja.md）

## 次のアクション

- [x] V-01 を確かめる最小のプラグインを作る（2026-12-04。Joplin の外での事前確認は合格）
- [x] V-01 の Joplin での手動確認（2026-12-04、合格。M-6 は試作のログ表示の不備で、保存はできていた）
- [x] V-02 の準備（2026-12-04）。draw.io の iframe の中の記録スクリプトと、Joplin の外から通信を記録する補助ツールを作成。Joplin の外での事前確認は合格
- [x] V-02 の Joplin での手動確認（O-1〜O-14、2026-12-04、A のみ）。実際の外部通信は 0 件。合格。外部へ出ようとする経路が 7 つ残っている（製品で無効にする）。ネットワークを切った状態でも動くことを確認済み
- [x] 描画エンジンを決める（2026-12-04、draw.io に決定。オーナーの判断）
- [x] このリポジトリを作り、成果物を移す（2026-12-04）
- [x] V-03 の準備（[verification/V-03.ja.md](./verification/V-03.ja.md)、`spike/v03/`、2026-12-04）。Joplin の外での事前確認は合格
- [ ] V-03 の Joplin での手動確認（P-1〜P-10）
- [ ] V-04〜V-06（[02 の 7 章](./study/02_engine-selection.ja.md)）
- [ ] joplin-plugin-diagram-chart の条件書・指示文書（外部と通信しないこと、CSS で外部を読む経路などの教訓）と、本案件の要件を突き合わせる。資料は joplin-work の `joplin-plugin-diagram-chart` ブランチにある
