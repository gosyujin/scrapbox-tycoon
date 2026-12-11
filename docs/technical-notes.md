# 技術的な注意点・変更禁止の不変条件

各節の経緯・原因調査は `docs/decisions/` の同番号のファイルにある。

## 変更禁止の不変条件 (修正内容と回帰テスト)

### 2. GitHub 同期失敗が `Uncaught (in promise)` として出る問題 (`291b9e3`)

一方で、**別の実バグ**を特定して修正した: `scheduleSync()` のデバウンス
タイマーと `runSync()` の失敗時リトライタイマー、この 2 箇所の内部発火
(`void this.syncNow()`) に `.catch()` が付いていなかった。`runSync()` は
失敗時に状態更新・リトライ予約まで済ませてから re-throw する
(直接 await している `syncNow()`/`listOrphanedRemotePages()` の呼び出し元に
知らせるための re-throw であり、内部発火側では拾う必要がない) にも
関わらず、内部発火側に `.catch()` がなかったせいで「処理済みのはずの失敗」が
未処理の Promise rejection としてコンソールに出ていた。両箇所に
`.catch(() => {})` を追加。

`test/sync-unhandled-rejection.test.mjs` で、ref 更新を強制的に 422 で
失敗させ続けても unhandled rejection が発生しないことを回帰テスト化。
修正前のコード (`.catch()` を外した状態) に戻すと、ユーザー報告と**全く同じ
エラーメッセージ・スタック形状**で failing することを確認済み —— テストが
実際にこのバグを捉えていることの裏付け。

### 4. ページを空にすると一覧と中身が食い違うバグ (`a6c1cbb`)

**修正:** 実 Scrapbox の export JSON (ユーザーが以前提示) が実際にこの挙動を
持つことを確認済みで、それに合わせた: 空になったページは "Untitled"
(既に存在するなら既存の `uniqueTitle()` ヘルパーで "Untitled_2" ...) に
リネームする、通常のタイトル変更と同じパスを通す形にした。ただし
`onChange` は「変更なしで開いて閉じただけ」でも blur ごとに毎回発火するため、
既に "Untitled" 系のページを無変更で再保存する度に "_2" → "_3" と番号が
増え続けないよう、`/^Untitled(_\d+)?$/` にマッチする場合は現在のタイトルを
維持するガードを入れている。

### 6. 同期直後にPC/スマホの表示が古い内容へ「巻き戻る」問題 (`0709f2c`)

**修正:** `GitHubStore` の全リクエストに `cache: 'no-store'` を付けて
ブラウザの HTTP キャッシュを明示的に無効化した (`git/commits/<sha>` や
`git/trees/<sha>` のような sha 直参照は本来キャッシュされても内容的には
無害だが、可変な ref の読み取りだけ区別して個別対応するより、全リクエスト
一律で無効化する方が単純で安全)。回帰テスト
`test/sync-http-cache.test.mjs` で、`GitHubStore`/`GitHubSyncStore` が
発行する全リクエストの `init.cache` が `'no-store'` であることを検証
(この変更を戻すと fail することを確認済み)。インメモリの API モックには
実ブラウザの HTTP キャッシュ自体は無いため、このテストは「不整合の再現」
ではなく「修正が確実に効いた状態を維持する」ためのもの。

### 7. 2台で同じページを編集すると片方の更新が無言で消える問題

**修正:** `pull()` で dirty なページを見つけたとき、そのページの
remote `updated` が最後に同期した時点の値と食い違っていれば
(＝本当に他デバイスがその後編集した)、リモートの内容を捨てずに
別ページとして保存し、既存の `mergeCandidate` / 統合バナーの仕組み
(タイトル衝突時に app.ts が使っているのと同じもの、`app.ts:742` 周辺)
で「〇〇 (sync conflict)」という別ページとして残すようにした
(`github-sync-store.ts` の `stashConflictIfDiverged()`)。同じ食い違いに対して
再送のたびに複製が増えないよう `meta.conflictSeen` で一度スタッシュした
差分を記録している。ページタイトルが同一で内容だけ食い違う「本当の
競合」だけを検出する狙いなので、両デバイスで同時に新規作成した場合の
タイトル衝突 (同期上一度も見たことのないタイトル) は対象外 —— そちらは
今回のバグとは無関係の別ケース。

回帰テスト `test/sync-conflict.test.mjs` で、2台の `GitHubSyncStore`
(ローカルストレージを分離し、1つの mock GitHub リモートを共有) を使って
この状況を再現し、負けた側の編集が別ページとして残ることを検証
(この変更を戻すと、実際の被害と全く同じ「消えたことを示すアサーションで
fail」することを確認済み)。

### 8. 自分自身の push が「(sync conflict)」として別ページになる問題

**修正 (`github-sync-store.ts`):**
1. `push()` が `pushBatch()` を呼ぶ**前**に `meta.pendingPush[title] = updated`
   を localStorage へ永続化し、確認応答後に消す。`stashConflictIfDiverged()` は
   remote の `updated` が `pendingPush` と一致したら自分の書き込みとして
   `lastSyncedUpdated` を進めるだけで stash しない。
2. 保険として、remote ページを取得した後にローカルと `lines` を比較し、同一内容
   なら競合扱いにしない (`pendingPush` を持たない旧 meta でも誤判定しない)。

回帰テスト: `test/sync-own-push-not-conflict.test.mjs` (mock に「PATCH は適用
されるが 500 を返す」`setLostAckOnRefUpdate` を追加。修正を外すと両ケースとも
fail することを確認済み)、`test/diff.test.mjs`。

### 9. 無変更の保存が dirty になり競合を量産する問題 / 同期ポーリング

**修正:** `GitHubSyncStore.savePage()` は既存と同一内容なら no-op
(`isNoopSave()`)。これを外すと、ページを開いて閉じただけで dirty+`updated` 更新となり、
他デバイスの編集と食い違って「(sync conflict)」ができる。`runSync()` の pull 省略
(`meta.lastPulledHeadSha`) は **pull 前に読んだ HEAD** を保存すること (push 後に読む
`lastSyncedCommitSha` は表示用で、未 pull の他デバイスのコミットを含み得るため
流用すると取りこぼす)。詳細: [decisions/09](decisions/09-noop-save-conflict-and-polling.md)

### 10. エディタのインデントセル (`.sbe-ws`) を inline-block に戻さない

インデントの空白 1 文字 = 1 セル (1.2em) は、`inline-block` ではなく**通常のテキストのまま**
`letter-spacing: calc(var(--cell) - 1ch)` (等幅フォント) で幅を作っている (全角空白は `1em`、タブは
`tab-size: var(--cell)` で別クラス)。`inline-block` + `overflow: hidden` だと、ブラウザがキャレットを
セルの右端ではなく**中の空白文字の素の幅の位置**に描くため、インデント末尾でキャレットが本文より約 15px
左に出て、移動幅も最初の 1 歩だけ半分になる。`white-space: pre` を外すと、空白の直後が折り返し候補になり、
長い URL / 単語がバレットの行から次行へ落ちる。

## 未検証 (実機確認が必要)

- **Service Worker のキャッシュ限定 (2026-12-11, sw.js)**: `localhost` での動作と、他アプリのキャッシュ(`gt-*` / `fog-data`)が残ることは確認済み。
  本番 `https://gosyujin.com/scrapbox-tycoon/`(スコープ `/scrapbox-tycoon/`)での `?v=<sha>` の保存と、deploy ジョブの権限(`pages: write` / `id-token: write` をジョブ単位に移した)での公開成功は未確認。
- **インデントセル・コードのガイド線 (#10)**: Chrome (デスクトップ) では空白・全角空白・タブ・混在のキャレット移動幅と
  長い URL の折り返しを確認済み。iOS Safari での `letter-spacing` / `tab-size: <length>` の効き方とキャレット位置は未確認。
- **3-way マージ (decisions/13)**: 自動テストは Node 上のモック GitHub API のみ。実機 2 台で (1) 同じページの別行編集がマージされるか、(2) 同じ行の編集でマーカーとバナーが出て 1 タップで解消できるか、(3) 2 台が別々に解消しても競合ページが増えないか、(4) 長いページ (数百行) でマージが重くないか (`diffLines` は O(n·m)) を要確認。
- **同期バッジの段階表示**: PC ブラウザでの表示 (色・スピナー・エラー時) は確認済み。スマホ幅での見え方と、ダークモード・「視差を減らす」設定での見え方は実機未確認。
- **同期の安全化 (decisions/12)**: 自動テストは Node 上のモック GitHub API のみ。実機で (1) スマホで書いて PC に
  10 秒前後で出るか、(2) iOS Safari / ホーム画面 PWA で Web Locks (`navigator.locks`) が効き、凍結したタブの
  ロックで他方が 20 秒止まらないか、(3) 同期ログに `PushConflictError` 由来の再試行 (error 状態の連続) が
  出ていないかを要確認。
- **日本語 IME の変換中 (CodeMirror エディタ, decisions/11)**: 自動テストでは確定済み文字の挿入までしか
  確認できていない。変換中はキー入力ごとに decoration が再構築されるので、PC/スマホ (特に iOS Safari)
  で変換中にカーソルが飛ぶ・変換が途切れる等が無いか要確認。
- **iOS のキーボード表示時のキャレット追従** (`cm-editor/mobile.ts`): `visualViewport` を差し替えて
  「キーボードが開く」状況を模擬したテストでのみ確認。実機で、行をタップ → キーボードが出た後に
  タップした行が隠れないか、Enter で行が増えても追従するかを要確認。
- **ポップアップと OS のコピーメニューの重なり (タッチ端末)**: 選択の下に出す設計だが実機未確認。
- **Mac の Ctrl+矢印**: OS の Mission Control / スペース切り替えに奪われる設定だとブラウザに届かない。
  Alt+矢印は単語移動の代わりに段落操作へ割り当てている (CodeMirror の既定の Alt+↑↓ も上書き)。

- **テロメア (行の最終編集時刻)**: 実機未確認。(1) スマホで 2 台間の同期後に時刻がそろうか、(2) 長いページでの入力時の重さ
  (`telomere.ts` はキー入力ごとに変更範囲だけ走査、保存時の `reconcileLineTimes` は行 diff)、(3) 行の移動 (Ctrl+↑↓) は「削除+追加」扱いで新しい時刻になる点が許容できるか。
- **ScrapboxShortcutKey 流のキー操作 (decisions/14)**: Chrome (デスクトップ) で Tab / Shift+Tab / Enter / 数字による
  ポップアップ操作、Ctrl+Q / Ctrl+Enter / Ctrl+; / Ctrl+Shift+Enter、`i` / `o`、Shift+H / Shift+N、
  `window.tycoonShortcut.onEditin` による上書きを実キー入力で確認済み。未確認: (1) **実際の IME 変換中**のキー
  (自動テストは `isComposing` / `keyCode 229` を無視することまで。変換中の Tab / Enter は従来どおり CodeMirror 側の処理)、
  (2) ランダムジャンプ (Alt+Q / Ctrl+1) は参照プロジェクトを読み込んだ状態で未実行、(3) UserScript 側の変更は未適用
  なので UserScript と組み合わせた動作は未確認、(4) 外付けキーボードの iPad。
- **ページツールバー・pin・複製 (decisions/15)**: Chrome (デスクトップ幅 / 375px のスマホ幅エミュレーション) で配置、メニューの
  ピン留め・複製・削除、`alt+p`、一覧の先頭表示を確認済み。未確認: (1) 実機 (iOS Safari) でのタップ操作・メニューの位置、
  (2) pin は端末ごと (同期しない) で、PC とスマホで別になるのが許容できるか、(3) 複製のタイトル規則 (`(copy)`) が本家の複製に合っているか、
  (4) 本家の編集メニューの項目の並び (閲覧専用ページでは見えなかったため知識ベース)。

## 既知の制限・未解決

- 個別ページを開いている間は、他デバイスの更新を自動反映しない (編集中の上書きを避けるため。一覧のみ自動再描画)。
- 実機 (スマホ PWA のバックグラウンド遷移時の即送信、バッジのタップ) は未確認。
- 「branch moved during save」の根本原因の特定は棚上げ。経緯は [decisions/02-sync-failure-unhandled-rejection.md](decisions/02-sync-failure-unhandled-rejection.md) の「調査の経緯」を参照。

### 残件 (キー操作・ページツールバー、2026-11-09 時点)

実装済みの範囲は [decisions/14](decisions/14-scrapboxshortcutkey-integration.md) と [decisions/15](decisions/15-page-menu-pin-duplicate.md)。
以下は意図して後回しにしたもの。

- **ScrapboxShortcutKey (UserScript) 側の変更が未適用**: tycoon 側の窓口 (`window.tycoonShortcut`) は出荷済みだが、UserScript
  を tycoon 上で動かす変更 (`@match` 追加、tycoon 上では自前の keydown 受けを付けない、`keybindings` の値を `impl.*` で引く、
  tycoon に無い機能の登録スキップ) は別リポジトリなので未着手。案は decisions/14 の「UserScript 側で必要な変更」。
  適用後に、UserScript と組み合わせた実ブラウザ確認 (二重発火しないか、UserScript 側のキー変更が tycoon に反映されるか) が要る。
- **ポップアップの記号キー (`"` `>` `+` `~` `#` `.`)**: Scrapbox の引用・箇条書き等のボタンが tycoon のポップアップに無いため未割り当て。
  ボタンを足し、`cm-editor/shortcuts.ts` の `POPUP_SYMBOL_LABELS` に「キー → ボタン名」を入れれば効く。
- **pin の同期**: 今は端末ローカル。全端末で揃えるなら Page フィールドか別ファイル (`pins.json`) で、同期層の no-op 判定・pull の内容同一判定・3-way マージ・push CAS の見直しが要る (decisions/15)。
- **ランダムの対象**: 参照プロジェクトのみ。本家のように自分のノートも含めるかは未決。
- **複製のタイトル規則・本家の編集メニューの並び**: 本家で確認できていない (閲覧専用ページでは編集メニューが見えない)。編集権限のあるプロジェクトで要確認。
- **本家のページ情報 (i) アイコン**: ツールバーに未実装 (作成/更新日時、行数などを出す場所として本家にある)。
- **実機確認**: IME 変換中のキー、iOS Safari でのツールバー・メニューのタップ、外付けキーボードの iPad (上の「未検証」)。

## テスト手法上の注意

### 4. ページを空にすると一覧と中身が食い違うバグ (`a6c1cbb`)

**テスト方法上の注意点 (アプリのバグではない):** Browser pane 上で
`element.blur()` を JS から呼んでも、`document.hasFocus()` が `false` の
状態では `document.activeElement` は変わるのに実際の `blur` イベントは
発火しないことがある。`ta.dispatchEvent(new FocusEvent('blur'))` で
明示的にイベントを発火させる必要がある。これに気づかず「新規ページ限定の
バグ」と誤診しかけた。

