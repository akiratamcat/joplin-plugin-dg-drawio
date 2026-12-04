# 描画エンジン 調査・選定結果

- 作成日: 2026-12-04
- 前提資料: [01_requirements.ja.md](01_requirements.ja.md)
- 進め方: 公開資料（README、公式ドキュメント、リリースノート、類似プラグインの実装と設計資料）を調べて机上で評価した。指示に従い、検証用プログラムは作っていない。未確認の事項は「要検証」として第 7 章にまとめた。

---

## 1. 結論

**決定（2026-12-04、オーナー）: 描画エンジンは draw.io にする。** V-01（Joplin のダイアログの中で動くか）と V-02（外部と通信しないか）の試作がどちらも合格し、draw.io がここまで動くなら draw.io で決めたい、というオーナーの判断。AntV X6 v3 は、今後 draw.io で解決できない問題が出たときの代替案として記録に残す。

| 区分 | エンジン | 理由 |
|---|---|---|
| **採用（2026-12-04 に決定）** | **draw.io（jgraph/drawio の webapp をプラグインに同梱）** | 要件をほぼ全部、**既製機能で** 満たせる。Apache-2.0 で MIT プラグインに同梱できる。VS Code・Obsidian でオフライン同梱の前例がある。SVG に図データを埋め込む形式（xmlsvg）が標準で用意されていて、ノート内保存・エクスポート要件と相性が良い |
| **次点（代替案）** | **AntV X6 v3** | MIT。Undo/Redo・グリッド・ステンシル・スナップライン・PNG/SVG 書き出しが v3 で本体に統合された。エディタ UI は自作が必要だが、webview への組み込みリスクは小さい。draw.io の組み込み検証で失敗したときの切り替え先にする（V-01・V-02 が合格したので、現時点では使わない） |
| 不採用 | JointJS（OSS 版）、maxGraph、LogicFlow、diagram-js ほか | 理由は第 4 章 |

**保存方式**: ノート本文の fenced code block（```` ```drawio ````）に、**draw.io の図データ（XML）を埋め込んだ SVG** を格納する（第 5 章の方式 B）。表示とエクスポートは「SVG をサニタイズしてそのまま出す」だけなので、viewer 側で描画エンジンを動かさずに済み、PDF/HTML エクスポートでも確実に図が出る。

**最大のリスク**: draw.io の公式ドキュメントでは「embed モードは embed.diagrams.net でのみサポート」となっていて、ローカル同梱は非公式の使い方になる。前例（vscode-drawio、drawio-obsidian）では実際に動いているが、Joplin の webview（iframe・CSP・URL スキーム）の中で動くかは、実装の最初の段階で確認する必要がある（7 章 V-01）。

---

## 2. 類似事例の調査

| 事例 | 種別 | エンジン／方式 | オフライン | 保存方式 | ライセンス | 参考にする点 |
|---|---|---|---|---|---|---|
| [marc0l92/joplin-plugin-drawio](https://github.com/marc0l92/joplin-plugin-drawio) | Joplin プラグイン | draw.io（オンライン embed） | **×**（README に「インターネット接続が必要」とある） | 画像リソース（PNG/SVG）＋ alt テキスト `drawio`、リソース名 `drawio-` で識別 | MIT | Joplin の中で draw.io を embed する流れ。2023 年以降は更新がなく、作者は Obsidian に移ってサポートを終了 |
| [hediet/vscode-drawio](https://github.com/hediet/vscode-drawio) | VS Code 拡張 | draw.io を git submodule で **同梱** | ○（既定でオフライン版を使う） | `.drawio.svg` / `.drawio.png`（XML をメタデータに埋め込み、保存のたびに画像も更新） | GPL-3.0（**コード流用は不可**、設計だけ参考にする） | webview 内のローカル draw.io を embed プロトコルで操作する方式の実績。`.drawio.svg` の運用 |
| [zapthedingbat/drawio-obsidian](https://github.com/zapthedingbat/drawio-obsidian) | Obsidian プラグイン | draw.io を submodule ＋ rollup で同梱 | ○（同梱からの推定） | SVG ファイル（`.drawio` も可） | MIT | MIT プラグインに draw.io を同梱した前例。ビルド方法（rollup でインライン化） |
| [jgraph/drawio-desktop](https://github.com/jgraph/drawio-desktop) | 公式デスクトップ版 | draw.io ＋ Electron | ○（更新確認以外は通信しない。**CSP でリモート JS を禁止**） | `.drawio` ほか | GPL-3.0（同梱不可） | CSP で通信を封じる方針。オフライン化の手本 |
| [neagix/joplin-excalidraw-v2](https://github.com/neagix/joplin-excalidraw-v2) | Joplin プラグイン | Excalidraw を同梱 | ○（できる限りローカル資産を使う） | リソース 2 つ（編集用 JSON と表示用 SVG）をノートからリンク | — | 「ソースデータ＋表示用 SVG」の 2 本立て。組み込みの Freehand Drawing との競合が報告されている |
| [Joplin Freehand Drawing（js-draw）](https://github.com/personalizedrefrigerator/joplin-plugin-freehand-drawing) | Joplin 組み込みプラグイン | js-draw | ○ | SVG リソース（画像としてノートに挿入） | MIT | ダイアログでのエディタ、プレビュー上の編集ボタン、自動保存・復元、別ウィンドウでの編集。画面処理の詳細は 2.1 |
| [akiratamcat/joplin-plugin-dg-plantuml](https://github.com/akiratamcat/joplin-plugin-dg-plantuml) | Joplin プラグイン（自作） | @plantuml/core を同梱 | ○ | fenced code block（ソーステキスト） | MIT | **エクスポート対応の要点**: 通常表示は viewer.js で非同期描画し、エクスポート時は markdown-it ルール内で同期描画して静的 SVG を出す。WASM・Worker が使えない制約、DOMPurify による SVG サニタイズ、印刷は対象外 |

**事例から分かったこと**

1. draw.io をローカルに同梱してオフラインで動かす方式は、VS Code・Obsidian の両方で実績がある。
2. 「図データを SVG/PNG に埋め込む」方式（draw.io の xmlsvg / xmlpng）が事実上の標準。
3. Joplin のエクスポートでは、**markdown-it の描画時点で静的 SVG を出せるかどうか** が成否を分ける（dg-plantuml の issue #16 の対応）。
4. 既存の Joplin 用 draw.io プラグインはオフラインに対応しておらず保守も止まっているため、新しく作る意味がある。

### 2.1 Freehand Drawing の画面処理（2026-12-04 にソースを確認）

personalizedrefrigerator/joplin-plugin-freehand-drawing（MIT、manifest の version 4.3.0、`app_min_version` 3.3.0、コミット 7d3baea）のソースを読んで、画面処理として参考になる点を調べた。MIT なので、出典を表記すればコードの流用もできる。

**結論**: ダイアログの画面処理（全画面表示、ボタン、閉じる前の確認、自動保存）と、ノートの表示に編集ボタンを付ける処理は、ほぼそのまま応用できる。ただし、js-draw はライブラリとして `webview.js` にバンドルされていて iframe を入れ子にしていないため、**V-01（ダイアログの webview の中の iframe で draw.io を動かすこと）の答えにはならない**。

**参考にする点**

| 項目 | Freehand Drawing の実装 | 本プラグインでの使い方 |
|---|---|---|
| ダイアログの全画面化 | `dialogs.setFitToContent(false)` を指定し、`joplin.window.loadChromeCssFile()` で Joplin の画面に CSS（`dialog/userchromeStyles/dialogFullscreen.css`）を足して、ダイアログの iframe を `100vw × 100vh` に広げる。ボタンがあるときは広げない（`:has(* > button)` で除外） | draw.io は広い画面が必要なので、同じ方法を使う |
| Joplin のダイアログのボタン | 最初は「キャンセル」だけを出す（エディタの読み込みに失敗したときの逃げ道）。エディタが初期データを要求してきたら `setButtons([])` で消し、保存・終了はエディタ側の画面で行う | 同じにする。draw.io の Save / Exit を使い、Joplin のボタンは非常口として残す |
| 閉じる前の確認 | 未保存の変更があるときは「編集に戻る／保存する」の画面を webview の中に出し、あわせて Joplin のボタンを「変更を破棄」に切り替える（`dialog/webview/screens/showCloseScreen.ts`） | draw.io の `exit` イベントを受けたときの処理として使う |
| メッセージの流れ | webview が `GetInitialData` を送ると、本体が初期データと設定（自動保存の間隔、ツールバー、テーマ、ショートカット）を返す。保存は `saveSVG` → 本体が保存 → `SaveCompleted`。新規の図は、最初の保存の後は上書きに切り替える | draw.io の `init` → `load`、`save` → 保存完了の流れに対応させる |
| 自動保存と復元 | 一定の間隔で SVG をプラグインのデータフォルダ（`dataDir()/autosaves/autosave.svg`）に書き、「自動保存から復元」「自動保存を削除」コマンドを用意する | draw.io の `autosave` イベントで同じことをする（外部とは通信しない） |
| 編集ボタン | markdown-it のプラグイン本体は何もせず、`assets()` で CSS と JS を読み込むだけにする。JS は `joplin-noteDidUpdate` のたびに対象を探してボタンを付け、`webviewApi.postMessage` で本体に編集を依頼する | `drawio` ブロックに同じ方法でボタンを付ける |
| ボタンを付けない場面 | **Rich Text エディタ、HTML ノート、エクスポートした HTML には付けない**（Rich Text エディタで付けると、ボタンがノートの一部として保存される）。`webviewApi` がなければエクスポートと判断する。処理済みかどうかは、要素に属性を足すと Rich Text エディタで保存されてしまうため、`ondblclick` が設定済みかどうかで判断する | Rich Text エディタで本文が書き換わる問題（V-03）への対策として守る |
| 別ウィンドウでの編集 | `window.open('file://…/dialog/window/index.html')` で別ウィンドウを開き、その中で `webviewApi` を真似て、ダイアログ版と同じ webview のコードを動かす（`dialog/DrawingWindow.ts`、`dialog/window/window.ts`）。ダイアログ版と別ウィンドウ版は共通の抽象クラス（`AbstractDrawingView`）で切り替える | **V-01 が不合格だったときの「別ウィンドウ方式」の実例**。エディタの表示部分を抽象化しておく設計も参考にする |
| 設定 | ショートカットキーの変更、全画面にするかどうか、Joplin のテーマに合わせるかどうか、自動保存の間隔 | 設定項目を決めるときの参考にする |

**そのままでは使えない点・注意点**

- **保存方式が違う**: Freehand Drawing は SVG をリソースとして保存し、上書きのときはリソースの中身だけを差し替える（ノート本文は書き換えない）。方式 B（第 5 章）では、ノート本文の同じブロックを探して置き換える必要があり、この部分は参考にならない。新規挿入（`insertText` コマンド）と、選択中の文字列からリソースを特定する処理は参考になる。
- **別ウィンドウの CSP が効いていない**: `index.html` は `<meta name="Content-Security-Policy">` と書いていて（正しくは `http-equiv`）、`self` にも引用符がない。そのため CSP は実際には効いていないと考えられる。真似るときは正しく書き直す（N-02、R-3）。
- **postMessage の確認が甘い**: 別ウィンドウでは送り先に `'*'` を使い、受け取る側の確認も origin が `file:` で始まるかどうかだけになっている。本プラグインでは送信元のウィンドウ（`event.source`）も確認する。
- **draw.io では中継が 1 段増える**: draw.io を使う場合は「Joplin 本体 ↔ webviewApi ↔ ダイアログの `webview.js` ↔ postMessage ↔ draw.io の iframe」となり、Freehand Drawing より中継が 1 段多い。この中継が V-01 の確認対象になる。

---

## 3. 候補エンジンの比較

### 3.1 候補一覧

| 候補 | 種別 | ライセンス | 最新状況（調査時点） | 要件との関係 |
|---|---|---|---|---|
| **draw.io**（= diagrams.net。同じ製品で、現在は draw.io に名称を戻している） | 完成品の Web エディタ | Apache-2.0（図形ライブラリ・アイコンは「Atlassian 製品への組み込み禁止」の追加条件あり。本件は該当しない） | 活発に開発中。ただし **PR は受け付けない**（コアチームだけで開発） | エディタ一式が揃っている |
| **AntV X6** | 作図エンジン（ライブラリ） | MIT | v3.1.7（2026 年 3 月頃）。v3 で 11 個のプラグインを本体に統合。英語ドキュメントあり。Star 6.8k | エンジンは充実、UI は自作 |
| **JointJS**（@joint/core） | 作図エンジン（ライブラリ） | MPL-2.0（未改変で同梱すれば MIT と両立） | 継続開発中。Undo/Redo・ステンシル・スナップライン・Halo などは **商用の JointJS+ に限られる** | OSS 版ではエディタ機能が足りない |
| **maxGraph** | 作図エンジン（mxGraph の後継、TypeScript） | Apache-2.0 | v0.25.2（2026-11-20）。**0.x のため API が不安定**。Star 1.2k | draw.io と同じ系統の XML。UI はない |
| **LogicFlow**（滴滴） | フローチャート向けのエンジン | Apache-2.0 | 継続開発中。Undo/Redo は本体にあり、スナップショット書き出しは拡張にある | フロー図に特化。UML/ER は弱い。資料は中国語が中心 |
| **diagram-js**（bpmn.io） | 作図ツールキット | MIT（bpmn-js は独自ライセンスで別物） | 継続開発中 | コマンドスタック（Undo）、パレット、コンテキストパッドはある。図形は全部自作 |

### 3.2 対象外にしたもの

| 候補 | 理由 |
|---|---|
| Excalidraw | 手書き風のため、指示どおり除外 |
| tldraw | 独自ライセンス（本番利用にはライセンスキーが必要）で MIT と両立しない |
| GoJS / yFiles / JointJS+ | 商用ライセンス |
| bpmn-js | bpmn.io 独自ライセンス（ロゴ表示義務など）。用途も BPMN に特化 |
| React Flow（xyflow） | MIT だがノードベース UI 向け。Undo/Redo の例は有料の Pro。draw.io のような自由作図には向かない |
| drawio-desktop / vscode-drawio のコード | GPL-3.0 のため流用不可（設計の参考だけ） |
| Konva / Fabric.js など汎用 Canvas ライブラリ | 接続線・ルーティング・図形ライブラリをすべて自作することになり、工数が大きすぎる |

### 3.3 要件ごとの対応状況

○ = 標準機能で対応 / △ = 一部対応または自作が必要 / × = 非対応（自作か商用版が必要）

| 要件 | draw.io | AntV X6 v3 | JointJS（OSS） | maxGraph | LogicFlow | diagram-js |
|---|---|---|---|---|---|---|
| N-01 MIT と両立 | ○ Apache-2.0 | ○ MIT | ○ MPL-2.0（未改変） | ○ Apache-2.0 | ○ Apache-2.0 | ○ MIT |
| N-02 完全オフライン | △ 同梱できるが、外部通信機能を無効化・削除する作業が必要 | ○ | ○ | ○ | ○ | ○ |
| F-02 GUI 作図（編集 UI 一式） | ○ 完成品 | △ 部品は揃っている。ツールバー・プロパティパネルは自作 | × 大部分を自作 | △ 操作は内蔵、UI は自作 | △ 拡張で一部 | △ パレット等はある、図形・UI は自作 |
| F-03 図形・接続線・テキスト | ○ | ○ | ○ | ○ | ○ | △ 図形描画は自作 |
| F-08 グリッド | ○ | ○ | ○ | ○ | ○ | ○（グリッド・スナップのモジュール） |
| F-09 Undo/Redo | ○ | ○ History | × JointJS+ のみ | ○ | ○ | ○ CommandStack |
| F-10 UML/ER 図形 | ○ 標準ライブラリが豊富 | △ 例はある。図形定義は自作 | △ | △ 自作 | × | × |
| F-11 PNG/SVG 書き出し | ○ | ○ Export（PNG/JPEG/SVG） | △ SVG は DOM から取得、PNG は自作 | △ SVG canvas で可能 | ○ Snapshot 拡張 | △ |
| F-06/F-07 との相性（データ＋SVG） | ◎ xmlsvg（SVG に XML を埋め込む）が標準 | ○ toJSON ＋ SVG 書き出し | ○ | ○（draw.io 系 XML） | ○ | △ |
| C-04 webview への組み込み | △ 巨大な Web アプリを iframe で動かす必要がある（要検証） | ○ 普通の npm ライブラリ | ○ | ○ | ○ | ○ |
| 配布サイズ | × 大きい（不要な資産の削減が必須、要計測） | ○ | ○ | ○ | ○ | ○ |

### 3.4 重み付き評価

5 段階評価 × 重み（重みは要件資料の 7 章）。満点は 155。

| 観点（重み） | draw.io | X6 v3 | JointJS | maxGraph | LogicFlow | diagram-js |
|---|---|---|---|---|---|---|
| GUI 作図機能の完成度（5） | 5 | 3 | 2 | 3 | 3 | 2 |
| 実装工数の少なさ（5） | 5 | 3 | 2 | 2 | 3 | 2 |
| 保存・エクスポートとの相性（4） | 5 | 4 | 4 | 4 | 3 | 3 |
| Undo/Redo（3） | 5 | 5 | 1 | 5 | 5 | 5 |
| UML/ER（2） | 5 | 3 | 3 | 2 | 2 | 1 |
| グリッド（2） | 5 | 5 | 5 | 4 | 5 | 4 |
| PNG/SVG 書き出し（2） | 5 | 4 | 2 | 3 | 4 | 2 |
| 保守状況・事例（3） | 4 | 4 | 4 | 3 | 4 | 4 |
| 配布サイズ・性能（2） | 1 | 4 | 4 | 4 | 4 | 5 |
| webview への組み込みやすさ（3） | 2 | 5 | 5 | 5 | 5 | 5 |
| **合計** | **135** | **120** | **94** | **109** | **114** | **98** |

---

## 4. 評価の詳細

### 4.1 draw.io（採用）

**長所**
- 図形（フローチャート、UML、ER、BPMN、ネットワークなど）、接続線（ルーティング、追従）、テキスト、グリッド、スナップ、Undo/Redo、PNG/SVG 書き出しが **すべて既製**。プラグイン側で作るのは「ホスト（Joplin との橋渡し）」だけになる。
- embed プロトコル（`embed=1&proto=json`）が文書化されている。`init` → `load`（XML、または XML 入りの SVG/PNG を渡せる）→ `save` / `autosave` / `exit`、`export`（`xmlsvg` / `xmlpng` / `svg` / `png` など）というメッセージのやりとりで、ホスト側の実装は小さく済む。
- `xmlsvg` 形式は「普通の SVG でありながら、XML を埋め込んでいて再編集できる」。保存方式 B（第 5 章）と完全に一致する。
- オフライン同梱の前例が 2 件ある（vscode-drawio、drawio-obsidian）。公式のデスクトップ版も CSP で外部 JS を禁止していて、オフライン化の手本になる。
- Apache-2.0 なので、MIT プラグインに同梱できる（LICENSE・NOTICE の同梱と改変箇所の明示が必要）。

**短所・リスク**
- **R-1 embed のローカル同梱は公式サポート外**。ドキュメントでは「embed モードは embed.diagrams.net でのみサポート」とされている。前例では動いているが、draw.io のバージョンを上げたときに壊れるおそれがある → バージョンを固定し、上げるときは回帰確認をする。
- **R-2 Joplin webview での動作が未確認**。ダイアログ／パネルの webview の中に、プラグインのディレクトリにある `index.html` を iframe で読み込めるか（URL スキーム、CSP、postMessage の origin、キーボードショートカットの横取り）。→ 7 章 V-01。駄目なら X6 に切り替える。
- **R-3 外部通信の完全な遮断**。`stealth=1`（外部サービスが必要な機能を全部無効化。公式に文書化されている）に加え、`offline=1` / `local=1`（非公式の情報）、プラグイン・テンプレート・PlantUML/Mermaid 連携などを無効化する。さらに **iframe 内の index.html に厳しい CSP（`connect-src 'self'` など）を付けて、技術的に通信を封じる**。DevTools のネットワークログで通信がないことを確認する。
- **R-4 配布サイズ**。webapp 全体は大きい。使う言語（ja/en）と図形ライブラリに絞り、不要な資産（他言語、外部連携用スクリプト、テンプレート画像など）を削る。具体的なサイズは要計測。
- **R-5 商標**。「draw.io」は登録商標。プラグイン名・アイコンには使わず（例: `dg-diagram`）、説明文で「draw.io（Apache-2.0）を同梱」と書く程度にとどめる。
- **R-6 外部からの PR を受け付けない**。不具合があってもプラグイン側で回避するしかない。

### 4.2 AntV X6 v3（次点）

- MIT。v3.0 で History（Undo/Redo）、Snapline、Selection、Transform、Keyboard、Clipboard、Stencil、Dnd、Export、MiniMap、Scroller が `@antv/x6` 本体に統合され、依存関係が単純になった。英語ドキュメントもある。
- 普通の npm ライブラリなので、Joplin のダイアログ webview に webpack でバンドルして組み込むのが簡単。サイズも小さい。
- 欠点は、**draw.io のようなエディタ UI（ツールバー、図形パレットの中身、スタイル・プロパティ編集、テキスト編集の細部、接続点の UI）を自作する必要がある** こと。工数は draw.io 案の数倍になる見込み。UML/ER の図形も自分で定義する必要がある。
- 保存は `graph.toJSON()` ＋ SVG 書き出しで、方式 B と同じ構成（SVG の `<metadata>` に JSON を埋め込む）にできる。
- **draw.io の V-01 が不合格だった場合の切り替え先** にする。保存形式・ビューア・エクスポートの層はエンジンに依存しない設計にしておけば、切り替えの影響はエディタ部分だけで済む。

### 4.3 JointJS（不採用）

OSS 版（MPL-2.0）にはグリッドや基本図形はあるが、Undo/Redo（CommandManager）、Stencil、Halo、Inspector、Snaplines、PaperScroller、画像書き出しは商用の JointJS+ に限られる。必須・重要要件を満たすための自作量が最も多い。

### 4.4 maxGraph（不採用、ただし注目）

mxGraph の正式な後継で Apache-2.0。draw.io と同じ系統の XML モデルと Undo を持つ。ただしまだ 0.x で API が変わり続けていて、エディタ UI もない。draw.io と同等の UI を作るのは現実的ではない。将来、**ビューア側で XML から SVG を描くエンジン** として使う可能性はある（方式 C を検討するとき）。

### 4.5 LogicFlow（不採用）

フローチャート・業務フローに特化していて、Undo/Redo・グリッド・スナップショット書き出しはある。ただし UML/ER のような汎用作図は弱く、資料も中国語が中心。X6 より優位な点が少ない。

### 4.6 diagram-js（不採用）

MIT で、コマンドスタック・パレット・コンテキストパッドなど「エディタの骨組み」は優秀。ただし図形の描画（レンダラー）をすべて自作する必要があり、汎用作図に必要な図形の量を考えると工数が大きい。

---

## 5. 保存方式の検討（F-05〜F-07）

C-01（エクスポート時は markdown-it の描画時点で静的 SVG が必要）を前提に比べた。

| 方式 | 内容 | ノート内テキスト（F-06） | PDF/HTML エクスポート（F-07） | 実現性 | 評価 |
|---|---|---|---|---|---|
| A | SVG リソース（XML 埋め込み）を添付し、`![](:/id)` で参照（marc0l92 / Freehand Drawing / vscode-drawio の方式） | × データはリソース側 | ◎ Joplin 本体の画像処理に乗るだけ | ◎ | 確実だが F-06 を満たさない |
| **B** | **fenced code block ```` ```drawio ```` の中に、XML を埋め込んだ SVG（xmlsvg）のテキストを格納** | ○ ノート本文に入る（ただし人が読む形式ではない） | ◎ markdown-it ルールで SVG をサニタイズしてそのまま出すだけ。エンジン不要で同期処理 | ○ | **採用** |
| C | fenced block には XML だけを入れ、表示・エクスポートのたびに描画エンジンで SVG を作る（Mermaid・dg-plantuml の方式） | ◎ XML のまま（非圧縮なら読める） | △ draw.io／maxGraph を viewer とエクスポートの中で同期実行する必要があり、重い・未検証 | △ | 将来の検討課題 |
| D | fenced block に XML、表示用 SVG はリソースに分けて、ブロックから ID で参照 | ◎ | △ markdown-it ルールの中からリソースを同期的に解決できるか未確認。同期のタイミングがずれたときや孤立リソースの問題がある | △ | 不採用 |

**方式 B の詳細**

````text
```drawio
<svg xmlns="http://www.w3.org/2000/svg" ... content="（圧縮された draw.io XML）">
  ...描画内容...
</svg>
```
````

- **表示**: content script の fence ルールが `drawio` ブロックを `joplin-editable` で包み、SVG を出力する。通常表示ではサニタイズ（DOMPurify）を viewer.js 側で行う。エクスポート時は dg-plantuml と同じく `window` がある環境で同期的にサニタイズし、静的 HTML として出す。エンジンを読み込まないので、表示も軽い。
- **編集**: プレビュー上の編集ボタン（またはコマンド）→ ダイアログで draw.io を起動 → `load` に SVG をそのまま渡す（draw.io は XML 入りの SVG を読み込める）→ 保存時に `export format=xmlsvg` で受け取り、ノート内の同じブロックを書き換える。ブロックの特定には info 文字列に ID を付ける（例: ```` ```drawio id=8f3a ````）。
- **フェンス衝突**: SVG・XML 属性の中にバッククォート 3 つが出ることは通常ないが、念のため書き出し時に確認し、必要なら長いフェンスを使う（C-05）。
- **注意点**:
  - draw.io の SVG は HTML ラベルに `<foreignObject>` を使い、`<switch>` で代わりのテキストを持つ。サニタイズで foreignObject を落とすとラベルが代わりの表示になるため、許可リストを設計する（N-06 とのバランス）。
  - ノートのサイズが増える（図 1 枚で数十 KB 程度の見込み、要計測）。Joplin の全文検索に SVG のテキストが入る。
  - 人が直接編集する用途には向かない。要件資料 5.1 の調整のとおり。
- 設定で方式 A（リソース保存）も選べるようにしておくと、モバイル表示や他アプリとの互換（N-07）を重視するユーザーにも対応できる（Phase 2 以降）。

---

## 6. 採用構成の概要（draw.io）

```
Joplin デスクトップ
├─ プラグイン本体（index.ts）
│   ├─ コマンド: 図を挿入 / 図を編集 / PNG・SVG 書き出し
│   ├─ ノート本文の読み書き（drawio ブロックの特定と置き換え）
│   └─ ダイアログ（webview）
│        └─ iframe: 同梱 draw.io（index.html?embed=1&proto=json&stealth=1&lang=ja...）
│             ↕ postMessage（init / load / save / autosave / export / exit）
├─ content script（markdown-it）
│   ├─ ```drawio → SVG 出力（通常時: viewer.js でサニタイズ / エクスポート時: 同期サニタイズ）
│   └─ viewer.js: 編集ボタン → プラグイン本体に postMessage
└─ 同梱資産: drawio/（固定バージョン・不要資産削減・厳しい CSP 付き index.html）
```

- draw.io の取得元: jgraph/drawio のリリースタグ（`src/main/webapp`）から、不要資産を削った固定バージョンの資産を **本リポジトリに取り込んで管理する**。ビルド時も実行時も外部から取得しない（要件資料 N-02 の目的 1）。バージョンを上げるときは、手作業で取り込み直して回帰確認をする。
- THIRD_PARTY_NOTICES に draw.io（Apache-2.0）、DOMPurify などを記載する。
- Phase 1: 挿入・編集・表示・PDF/HTML エクスポート・グリッド・Undo/Redo（draw.io 標準）
- Phase 2: PNG/SVG 書き出しコマンド、方式 A の選択、設定画面（テーマ、既定の図形ライブラリなど）

---

## 7. 実装の最初の段階で確認すべき事項（要検証）

今回は試作しない指示のため、次の項目は **実装の初期に Go/No-Go 判定として確認** する。V-01 が不合格なら X6 に切り替える。

| ID | 確認項目 | 合格基準 | 不合格時の対応 |
|---|---|---|---|
| V-01 | Joplin のダイアログ／パネル webview の中で、同梱の draw.io を iframe で起動できるか（URL スキーム、CSP、postMessage の origin、キー入力） | 起動して `init` を受け取り、`load` / `export` / `save` が往復できる | 別ウィンドウ方式（実例: Freehand Drawing の `window.open` ＋ `webviewApi` の模倣。2.1 参照）・`joplin.views.editors`（エディタプラグイン API）の利用を検討する。それでも駄目なら X6 に切り替え |
| V-02 | 外部通信がまったくないか | `stealth=1` ＋ CSP の状態で、作図・保存・書き出しの全操作について DevTools のネットワークログに外部へのリクエストがない | 該当する機能をソースから無効化・削除する |
| V-03 | xmlsvg を fenced block に入れ、viewer・Rich Text エディタ・PDF/HTML エクスポートで正しく表示されるか | foreignObject のラベル、日本語フォント、矢印が崩れない | サニタイズの許可リストを調整する。HTML ラベルを無効にした SVG 出力を使う |
| V-04 | 同梱サイズ | 不要資産を削った後で .jpl が許容範囲（目安で数十 MB 以内） | 図形ライブラリの絞り込み、圧縮 |
| V-05 | Joplin 最小バージョン | 3.1 以降（dg-plantuml にそろえる）で動く | 最小バージョンを引き上げる |
| V-06 | 大きな図や多数の図を含むノートでの表示性能 | 体感で遅延がない | SVG の最適化、遅延表示 |

**確認の結果**

- **V-01: 合格**（2026-12-04、Joplin 3.7.24、draw.io v32.8.0）。同梱の draw.io を、ダイアログの webview の中の iframe で `joplin-content://plugin-webview/<プラグインのフォルダ>/drawio/index.html` として開き、`init` / `load` / `save` / `export`（xmlsvg）/ `exit` が往復できた。保存した SVG を次に開いたときに読み込み直すこともできた。キー操作は Joplin に取られず、Esc でダイアログが閉じることもなかった。詳細は [verification/V-01.ja.md](../verification/V-01.ja.md)
- **V-02: 合格**（2026-12-04、Joplin 3.7.24、`stealth=1` と CSP の状態。draw.io の iframe の中の記録スクリプトで確認し、実際の外部通信は 0 件）。外部へ出ようとする経路は 7 つ残っていて、CSP と記録スクリプトが止めた: Google フォント（任意のフォント名、Mermaid の図、画像への書き出しでのフォントの埋め込み）、CSV の挿入の例のデータの画像（icons.diagrams.net）、URL での画像の挿入、図のリンク、画面の右下の GitHub のアイコン。ネットワークを切った状態でも、作図・保存・開き直しができた。製品では、これらの機能を設定や改変で無効にする。詳細は [verification/V-02.ja.md](../verification/V-02.ja.md) の「結果のまとめ」

---

## 8. 参考資料

- [jgraph/drawio（ライセンス、PR 方針、商標、図形ライブラリの追加条件）](https://github.com/jgraph/drawio)
- [draw.io Embed mode（embed プロトコル）](https://www.drawio.com/docs/reference/embed-mode/)
- [draw.io Embedding walkthrough](https://www.drawio.com/blog/embedding-walkthrough)
- [draw.io Supported URL parameters（stealth など）](https://www.drawio.com/docs/reference/supported-url-parameters/)
- [jgraph/drawio-desktop（オフライン・CSP 方針）](https://github.com/jgraph/drawio-desktop)
- [hediet/vscode-drawio](https://github.com/hediet/vscode-drawio)
- [zapthedingbat/drawio-obsidian](https://github.com/zapthedingbat/drawio-obsidian)
- [marc0l92/joplin-plugin-drawio](https://github.com/marc0l92/joplin-plugin-drawio)
- [neagix/joplin-excalidraw-v2](https://github.com/neagix/joplin-excalidraw-v2)
- [personalizedrefrigerator/joplin-plugin-freehand-drawing](https://github.com/personalizedrefrigerator/joplin-plugin-freehand-drawing)
- [akiratamcat/joplin-plugin-dg-plantuml（エクスポート時の同期描画、CSP の制約）](https://github.com/akiratamcat/joplin-plugin-dg-plantuml)
- [antvis/X6（v3 でのプラグイン統合、リリース）](https://github.com/antvis/X6/releases)
- [AntV X6 v3 の変更点（DeepWiki、二次資料）](https://deepwiki.com/antvis/X6/1.3-version-3.0-major-changes-and-plugin-consolidation)
- [JointJS ライセンス](https://www.jointjs.com/license) / [JointJS と JointJS+ の機能比較](https://www.jointjs.com/features)
- [maxGraph](https://github.com/maxGraph/maxGraph)
- [LogicFlow（@logicflow/core）](https://classic.yarnpkg.com/en/package/@logicflow/core)
- [diagram-js](https://classic.yarnpkg.com/en/package/diagram-js)
