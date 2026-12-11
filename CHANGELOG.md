# CHANGELOG

1エントリ1〜3行。経緯のあるものは `docs/decisions/` にリンクする。コミットは新しい順。
- 2026-12-11 Fixed(security): 同一オリジン(gosyujin.com)に同居する他アプリへの影響を減らした。(1) `sw.js` の activate が他アプリの Cache Storage まで消していたのを、自分の接頭辞 `scrapbox-tycoon-` のキャッシュだけ消すように変更し、キャッシュの読み出しも自分のキャッシュに限定。(2) `?v=<sha>` 付きの保存対象を `css/style.css` と `js/**/*.js` だけに限定(任意のクエリで増え続けない)。(3) `server.js` は既定で `127.0.0.1` のみ待ち受け(`HOST=0.0.0.0` で LAN に開く)、`/%` で落ちる・兄弟ディレクトリに出られる・`.git` が読める問題を修正。(4) deploy workflow の `pages: write` / `id-token: write` を deploy ジョブだけに付け、build は `npm ci --ignore-scripts`。Service Worker の実機(本番 gosyujin.com)での動作は未確認。PAT・ノート本文が同一オリジンの localStorage にある件は現状維持の課題 → [decisions/16](docs/decisions/16-token-storage-same-origin.md)
- 2026-11-14 Changed: rules は Bash(`cat` / `sed`)で読んだファイルには自動で届かないため、その場合は先に `.claude/rules/*.md` を読むよう CLAUDE.md に書いた。
- 2026-11-14 Changed: CLAUDE.md の同期層・エディタ・テストの注意を、ファイル別の `.claude/rules/*.md`(`paths` 付き。該当ファイルを開いたときだけ読み込まれる)に移した。不具合報告の見方・データ形の変更・Browser pane の blur など特定のファイルに結びつかない注意と、`no-store` を外さない理由は CLAUDE.md に残す(約6,200字→約2,500字)。
- 2026-11-09 Added/Changed: ページのランダム (🔀) と削除を本家 Scrapbox の配置に合わせ、ページカード右のツールバー (ページメニュー + ランダム) に移動。ページメニューに **ピン留め** (端末ローカル、一覧の先頭に表示) と **ページを複製** を追加。 → [decisions/15](docs/decisions/15-page-menu-pin-duplicate.md)
- 2026-11-09 Added/Changed: ScrapboxShortcutKey (UserScript) 流のキー操作を組み込み (選択ポップアップの Tab/Enter/数字操作、Ctrl+Q/Enter/;、行のブラケット化、Alt+Q ランダム、Shift+H/N、`i`/`o` は直前のキャレット位置へ)。**Tab は半角スペース挿入に変更**。`window.tycoonShortcut` で UserScript が割り当てを上書き可能 (UserScript 側の変更は未適用)。 → [decisions/14](docs/decisions/14-scrapboxshortcutkey-integration.md)
- 2026-11-01 Fixed: エディタのインデント表示を修正。(1) 長い URL / 長い単語の行でバレットだけが行頭に残り本文が次行に落ちる、(2) インデント末尾でキャレットが本文より左に描かれ、移動幅が 1 セルずつにならない (特に最初の 1 歩が半分)、(3) コードブロックの開始位置とコード内のインデントが区別できない、を解消。コード本文の開始位置にガイド線を追加。実機 (iOS Safari) は未確認。 → [technical-notes](docs/technical-notes.md)
- 2026-10-30 Added: Scrapbox の「テロメア」(行ごとの最終編集時刻を左端のバーの濃さで表示) を追加。`Page.lineTimes` を保存・同期・マージし、既存ページは `updated` で埋める。 → [features](docs/features.md)
- 2026-10-30 Changed/Fixed: 競合時に「(sync conflict)」コピーを作るのをやめ、基準版 (git 履歴) との行単位 3-way マージに変更。同じ行の衝突はページ内マーカーで両方残し、ページ上のバナーで 1 タップ解消 (解消しても競合が連鎖しない)。一覧に「⚠ 競合」表示、pull は 1 コミットのスナップショットから読む。 → [decisions/13](docs/decisions/13-three-way-merge-in-page-markers.md)
- 2026-10-30 Fixed: ページ一覧の最終同期コミット表示が、初回同期の実行中も「(未同期)」のままだった問題を修正。実行中は「(最新コミット確認中…)」、初回失敗時は「(確認失敗)」を出し、同期状態の変化に合わせてその場で更新する (データ変更のない同期では一覧が再描画されず古い表示が残っていた。同期完了後も `[Modified]` が出続けていたのも同じ原因で、ストア側の `dirtyCount` は完了時に 0 に戻っていた)。
- 2026-10-30 Removed: ページ画面の「同期: <hash>(<時刻>) ・ 更新: <時刻>」行 (`.sync-page-line`) を削除。描画時のスナップショットで古くなり、ライブ更新される同期バッジ (`#sync-status`) と重複していたため。ページ一覧の最終同期コミット表示は残す。 → [features](docs/features.md)
- 2026-10-29 Added: 同期バッジを段階表示に (待機中 → 同期開始 → 同期中[スピナー・受信/送信] → 完了 / 競合あり / エラー、4 段バーと色付き)。`SyncStatus.phase` / `conflictCount` を追加し、アイドルのポーリングは同期ログに残さないようにした。 → [features](docs/features.md)
- 2026-10-29 Fixed/Changed: 同期の安全化 (段階1)。push を compare-and-swap 化 (pull〜push の間に他端末が書いたページを上書きしない)、ローカル削除が他端末の編集を消す問題・競合コピー同士の連鎖競合・複数タブの古い meta を修正。編集後 2 秒で push、前面ポーリングを 10 秒に短縮。 → [decisions/12](docs/decisions/12-sync-cas-push.md)
- 2026-10-28 Changed/Added: ページエディタを textarea から CodeMirror 6 に置換 (クリックした行だけ記法を展開、他は描画済み)。選択ポップアップ (リンク/装飾)、Ctrl+矢印 (行) / Alt+矢印 (段落) のアウトライン移動・インデント、スマホでキーボードに隠れないキャレット追従を追加。 → [decisions/11](docs/decisions/11-codemirror-editor.md)
- 2026-10-18 Fixed/Changed: 無変更のページ保存が dirty になり「(sync conflict)」を量産していた問題を修正。前面表示中の 30 秒ポーリング・バックグラウンド移行時の即送信・同期バッジの時刻表示/タップで即同期を追加。 → [decisions/09](docs/decisions/09-noop-save-conflict-and-polling.md)
- 2026-10-11 Changed: 追加ボタンと検索フォームを画面下のフッターに固定 (gyazo-tycoon-viewer と同レイアウト、キーボード追従あり)。 → [features](docs/features.md)
- 2026-10-09 Added: ファビコン / apple-touch-icon / PWA アイコンを追加 (`icons/`、deploy workflow にも `cp -r icons` を追加)。
- 2026-10-07 (`5d4ed64`) Changed/Added: 競合コピー (sync conflict) を編集しても `_N` にならないよう stash 時に `lines[0]` を書き換え、「このページを削除」ボタンを追加。 → [decisions/08](docs/decisions/08-own-push-treated-as-conflict.md)
- 2026-10-07 (`6132a11`) Fixed/Added: 応答が届かなかった自分の push を「(sync conflict)」と誤認する問題を修正 (`meta.pendingPush`)、競合専用バナーと行単位 diff を追加。 → [decisions/08](docs/decisions/08-own-push-treated-as-conflict.md)
- 2026-09-26 (`927f121`) Fixed: 2台で同じページを編集すると片方が無言で消える問題を、競合を「(sync conflict)」ページに退避して修正。 → [decisions/07](docs/decisions/07-concurrent-edit-silently-lost.md)
- 2026-09-26 (`8854425`) Added: ページ一覧に接続先リポジトリへのリンク・最終同期コミット hash/時刻・`[Modified]` を表示。 → [features](docs/features.md)
- 2026-09-26 (`0709f2c`) Fixed: `GitHubStore` の全 fetch に `cache: 'no-store'` を付け、ブラウザ HTTP キャッシュで同期直後に表示が巻き戻る問題を修正。 → [decisions/06](docs/decisions/06-stale-ref-http-cache.md)
- 2026-09-26 (`a6c1cbb`) Fixed: ページを空にすると一覧と中身が食い違うバグを修正 (空ページは "Untitled" にリネーム)。 → [decisions/04](docs/decisions/04-empty-page-title-desync.md)
- 2026-09-26 (`e26e462`) Added: 設定画面に「同期ログをコピー（デバッグ用）」ボタン。 → [features](docs/features.md)
- 2026-09-26 (`291b9e3`) Fixed: 内部発火の同期失敗が `Uncaught (in promise)` として出る問題を修正 (`.catch()` 追加)。 → [decisions/02](docs/decisions/02-sync-failure-unhandled-rejection.md)
- 2026-09-26 (`38adcfe`) Changed: ヘッダーのアイコン群を PC・スマホ共に右寄せ。 → [features](docs/features.md)
