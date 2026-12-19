# Poppy の入口と Muse からの決済の記録

jin.x402jp.com に Personal Agent Protocol（Poppy）1.0 の入口を置き（[#28](https://github.com/kato9292929/Japan-Inflation-Nowcast/pull/28)）、Muse から x402 の決済まで通るかを確かめた記録。時刻は UTC。

## 結果

| 項目 | 結果 |
| --- | --- |
| 1章の確認 1：フレームワーク | Next.js 16.4.5（App Router）、Vercel。API は Node ランタイムの route handler |
| 1章の確認 2：OpenAPI / MCP | OpenAPI は無かったので `/openapi.json` を新設した（3.1、latest・series・movers の 3 本）。MCP（`/mcp`、Streamable HTTP）はあるが、series を無料で返すため poppy.json には載せていない（載せると x402 を迂回できる） |
| 1章の確認 3：402 の中身・facilitator | 下の「402 の中身」のとおり。facilitator は PayAI と判断した。根拠は、feePayer `CjNFTjvBhbJJd2B5ePPMHRLx1ELZpa8dwQgGL727eKww` が PayAI の `/supported` の Solana の feePayer と同じこと。Vercel の環境変数 `SOLANA_FACILITATOR_URL` の値そのものは、このセッションから見られないので未確認 |
| 1章の確認 4：x402 のライブラリ | @x402/core・@x402/next・@x402/svm・@x402/extensions 2.29.0、@payai/facilitator 2.4.3 |
| 1章の確認 5：自分への送金（payer = payTo）を facilitator が通すか | 文書からは決まらない。PayAI の文書に記載なし。x402 本体では、自分への送金を `invalid_self_payment` で拒む変更（x402 PR #3910）が提出中で、まだ取り込まれていない。CDP の facilitator は `self_send_not_allowed` で拒むと x402 の issue #4548 に記載がある。@x402/svm 2.29 の exact の検証には payer = payTo の確認は無い。実際に通るかは Muse での試行で決まる（下の「自分への送金」） |
| 1章の確認 6：AgentPay402 が自分への送金を止めるか | 止めない（kato9292929/x402-wallet-mcp の 64fea96、`src/remote/payments.ts` の `solanaPaymentProblem` を読んだ。確認しているのは署名者 2 人、送り先 ATA = payTo の ATA、金額・資産・memo。payer と payTo が同じかは見ていない）。読んだだけで、変更はしていない |
| バリデーター | キットの `validate`（Node 22.23.5）で本番を点検。`check https://jin.x402jp.com --milestone interfaces`：Foundation 12 passed・0 failed・0 warnings・53 skipped、Interfaces 2 passed・0 failed・0 warnings・63 skipped。`survey`：問題なし。skip は、サインイン・OAuth・Conversation などを JIN が提供していないことによる項目と、テスト用 Personal Agent（`keygen` で作って HTTPS で置くもの）を用意していないために Session の検証を見る項目 |
| Muse poppy.json 取得 | TODO（Muse の実行後に Vercel のログから記入） |
| API 呼び出し | TODO |
| 402 のあとの返答 | TODO |
| 自分への送金 | TODO |
| 別アカウント | TODO（自分への送金が拒まれたときだけ） |
| 取引 | TODO（Solscan で from・to・金額・fee payer を確認） |

## 402 の中身（本番、2026-12-05 に確認）

| | series | movers |
| --- | --- | --- |
| scheme | exact | exact |
| network | solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp | 同左 |
| payTo | 4s8XQC2WzRfgH8Xiep7ybnCW11VKRCMwxQF6jknx3VPf | 同左 |
| asset | EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v（USDC） | 同左 |
| amount | 10000（$0.01） | 20000（$0.02） |
| extra.feePayer | CjNFTjvBhbJJd2B5ePPMHRLx1ELZpa8dwQgGL727eKww | 同左 |
| maxTimeoutSeconds | 300 | 300 |

#28 の前後で同じ値。決済処理と payTo は変えていない。

## 本番での確認（2026-12-05）

- `curl -s https://jin.x402jp.com/.well-known/poppy.json`：200 で中身が返った（07:35:13）。protocol_version 1.0、organization.domain jin.x402jp.com、auth なし、apis は OpenAPI 1 件。
- テスト用の Poppy-Session（署名は無効、iss `https://jin-check.invalid`、kid `jin-check-kid`、User-Agent の末尾 `jin-poppy-check`）を付けて呼んだ：`/api/jin/latest` 200、`/api/jin/series` 402、`/api/jin/movers` 402、`/openapi.json` 200。JIN は Session を使わないので、検証せずに受け付ける（仕様 5.3）。
- ログ：Vercel のログはこのセッションから見られないため、上の呼び出しが `"event":"poppy_request"` の行として記録されたかは未確認（TODO：運用者が Vercel の Logs で確認）。
- 手元のテスト（tests-ts/poppy.test.ts）では、5 つの経路でログが 1 行ずつ出ること、ログに iss・typ・kid 以外の Session の中身（トークン全体・署名・sub）が出ないことを確かめている。

## ログの形

1 リクエストにつき 1 行の JSON を関数の stdout に出す。Vercel の Logs で `poppy_request` を検索すると出る。

```json
{"event":"poppy_request","route":"/api/jin/series","method":"GET","at":"2026-12-05T07:36:00.000Z","user_agent":"…","poppy_session":true,"poppy_version":"1.0","session":{"iss":"…","typ":"poppy-session+jwt","kid":"…"}}
```

対象の経路：`/.well-known/poppy.json`、`/openapi.json`、`/api/jin/latest`、`/api/jin/series`、`/api/jin/movers`。Poppy-Session が無いときは `"poppy_session":false,"session":null`。

## 注意

- Phantom は署名するときに Lighthouse の命令を足すことがある。facilitator によってはこれを拒む。AgentPay402 は PayAI を「Phantom の署名を受け付ける」と記録している。
