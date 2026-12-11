# 16. PAT とノート本文の置き場所(同一オリジン同居)は現状維持、課題として残す

## 経緯

`https://gosyujin.com/scrapbox-tycoon/` は、`gosyujin.com` 配下の別アプリ十数個と同じオリジンで公開されている。
localStorage / IndexedDB / Cache Storage / Service Worker 登録はオリジン単位で共有されるため、
このアプリの GitHub Fine-grained PAT(`scrapbox_tycoon_settings_v1`)とノート本文は、
同居アプリのどれかに XSS があれば読まれうる(2026-12-11 のセキュリティ監査で指摘)。

同じ監査の Service Worker・`server.js`・workflow の指摘は修正済み(CHANGELOG 2026-12-11)。
この件は設計判断が要るため、案を出したうえで **現状維持** とした。

## 案(決めたのは「現状維持」)

- A. サブドメイン分離(例 `scrapbox.gosyujin.com`)。根本対策。DNS と Pages のカスタムドメイン設定が要る。
  オリジンが変わるので端末ごとに PAT の再入力が必要。移行前に同期して未同期分を旧オリジンに残さないこと。
- B. PAT を `sessionStorage` に置く(暫定)。タブを閉じると消え、別タブの他アプリから読めなくなる。
  開き直すたびに再入力が必要。ノート本文は守れない。
- C. 現状維持(採用)。リスクは、PAT を「対象リポジトリ限定・Contents のみ・有効期限短め」にして抑える。

## 見直す契機

- 同居アプリに、外部入力を HTML として描画するもの(XSS の入り口)を増やすとき。
- 同居アプリを第三者に使わせる、または第三者のコードを載せるとき。
- そのときは A を第一候補にする。
