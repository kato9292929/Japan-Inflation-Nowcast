// 1 回の決済で本文を返すのは 1 回だけにする。同じ支払いを同時に送ると facilitator が同じ取引署名で
// 何本も「成立」と返すことがあるので、本文を返す前に取引署名を登録し、2 本目からは本文を返さない。
// 保存先は売り手ログと同じ Upstash Redis（SALES_LOG_KV_REST_URL / _TOKEN、キーは delivered:*）。
// 保存先が無い・応答しないときは本文を返す（決済した人を断らない）。
import { REFETCH_HEADER, REFETCH_PROOF_HEADER } from "@x402jp/delivery-receipt-verify";

const KV_TIMEOUT_MS = 2000;
// 再取得できる期間（7 日）＋ 1 日。Delivery Receipt の記録と同じ長さ。
const TTL_SEC = 60 * 60 * 24 * 8;

/** この取引署名で本文を返してよいか。先に登録した要求だけ true（登録できないときも true）。 */
export async function claimDelivery(network: string, tx: string): Promise<boolean> {
  const url = process.env.SALES_LOG_KV_REST_URL?.replace(/\/$/, "");
  const token = process.env.SALES_LOG_KV_REST_TOKEN;
  if (!url || !token) return true;
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify([["SET", `delivered:${network}:${tx}`, "1", "NX", "EX", TTL_SEC]]),
      signal: AbortSignal.timeout(KV_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const [r] = (await res.json()) as { result?: unknown; error?: unknown }[];
    if (!r || r.error) throw new Error(String(r?.error ?? "empty answer"));
    return r.result !== null; // NX で先客がいると null
  } catch (e) {
    console.warn("[delivery-once] 登録できないため、本文を返す", e);
    return true;
  }
}

/** 再取得に使う payment id。Solana は取引署名、EVM は署名した authorization の nonce。 */
function refetchId(req: Request, tx: string): string {
  const h = req.headers.get("payment-signature") ?? req.headers.get("x-payment");
  try {
    const p = JSON.parse(Buffer.from(h ?? "", "base64").toString("utf8")) as {
      payload?: { authorization?: { nonce?: unknown } };
    };
    const nonce = p.payload?.authorization?.nonce;
    return typeof nonce === "string" ? nonce : tx;
  } catch {
    return tx;
  }
}

/** 2 本目からの応答。決済は済んでいるので 402（払い直し）ではなく 409 で、再取得の方法を返す。 */
export function alreadyDelivered(req: Request, tx: string, resource: string): Response {
  const id = refetchId(req, tx);
  return Response.json(
    {
      error: "payment_already_used",
      message:
        "This payment has already been used for one response. Do not pay again. " +
        "If you did not receive the body, the paying wallet can fetch it again for 7 days without a new payment.",
      refetch: {
        method: "GET",
        url: resource + new URL(req.url).search,
        headers: {
          "PAYMENT-SIGNATURE": "the same payment header as this request",
          [REFETCH_HEADER]: id,
          [REFETCH_PROOF_HEADER]: 'base64url of {"ts":<unix seconds>,"sig":<signature>}',
        },
        sign_message: `x402-refetch-v1\n${id}\n${resource}\n<ts>`,
        docs: "https://github.com/kato9292929/delivery-receipt/blob/main/docs/spec.md",
      },
    },
    { status: 409 },
  );
}
