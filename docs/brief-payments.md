# 週次の整理の項目別販売と 3 通りの払い方

## URL

| URL | 料金 | 中身 |
| --- | --- | --- |
| `GET /api/jin/brief/items` | 無料 | その週の項目一覧（ID・タイトル・公表日・URL・価格・払える方法） |
| `GET /api/jin/brief/{item}` | $0.01 | 1 項目。数字ごとに出典 URL と verification（primary_checked / press_only） |
| `GET /api/jin/brief` | $0.05 | 全項目 |

既定は最新の週。`?week=YYYY-MM-DD` で過去の週。無い週・無い項目は 404 で、402 を出さない（課金しない）。

項目 ID（週をまたいで同じ名前）：`bankruptcy` `household` `cgpi` `rice` `vegetables` `tankan` `consumption-tax` `jin-relation` `calendar`。
その週に無い項目は一覧に出さず、URL は 404。中身は `src/data/weekly_brief.json` に週ごとに足す。記事の本文は入れない。
中身は英語だけにする（週次リサーチの日本語の .md は、英語に訳して入れる）。

## 402 の形（series・movers・brief・brief/{item} 共通）

- `PAYMENT-REQUIRED`（x402 v2）の `accepts` に Solana USDC と Base USDC（同額）。
  - Base は `X402_BASE_RECIPIENT` があり、facilitator（PayAI）の `/supported` に `eip155:8453` の `exact` が出ているときだけ並べる。
    @x402/core は、facilitator が受け付けないネットワークをルートに載せると初期化でプロセスを終了するため、載せる前に確かめる。
    確認結果はインスタンス内で使い回す（受け付けるときは 1 時間、受け付けないときは 5 分）。
  - Base を並べた 402 が作れないとき（facilitator に届かない等）は、Solana だけで作り直す。
- 同じ 402 に `WWW-Authenticate: L402 macaroon="…", invoice="…"`（bLIP-26）。
  - 請求書はリクエストごとに phoenixd の `POST /createinvoice` で作る（description は `JIN brief cgpi 2026-12-14` の形、有効 600 秒）。
  - macaroon は libmacaroons の V2 形式。identifier は version 0・payment hash・token id。caveat は `path`・`expires`・（brief は）`week`。`L402_MACAROON_SECRET` で署名。
  - 再送の `Authorization: L402 <macaroon>:<preimage>` は、署名・caveat・`sha256(preimage) == payment hash` を確かめ、
    payment hash を Upstash に `SET NX` で記録してから 200 を返す（1 つの preimage は 1 回だけ）。
    通らないときは新しいチャレンジつきの 402 で、理由を `X-L402-Error` に入れる。
  - phoenixd に届かない、記録先が無い、sats の価格が無いときは、L402 を付けない。

`/.well-known/x402.json`・`/openapi.json`・`/.well-known/poppy.json`・トップページの一覧には、今の設定で出せる払い方だけを載せる。

## 環境変数

`.env.example` の「JIN の有料 API の払い方」を参照。

## phoenixd（VPS）

- JIN（Vercel）から届くよう、TLS つきのリバースプロキシで `/createinvoice` だけを通す（Vercel の送信元 IP は固定でないため、IP では絞れない）。
- JIN に置くのは `http-password-limited-access`（請求書は作れるが、資金は動かせない方）だけ。
- auto-liquidity の設定は変えない（チャネルができるまで少額の受け取りは fee credit に積まれる）。
