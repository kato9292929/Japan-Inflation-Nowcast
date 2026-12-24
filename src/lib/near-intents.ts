// NEAR Intents（x402 exact・transaction-proof / instrument）の売り手側。
// 仕様: x402-foundation/x402 specs/schemes/exact/scheme_exact_near_intents.md の Resource Server Behavior。
//
// 買い手は Arbitrum の USDC を 1Click の一回限りの入金先へ送り、JIN は Solana の USDC を今までの payTo で受け取る。
// 402 に載せるのは入金先が未定の項目（payTo "x402:unresolved"）で、買い手が quote を送ると facilitator が入金先と
// 金額を決め、2 回目の 402 で返す。入金後の再送は facilitator の /settle が成功したときだけ中身を返す。
// どちらも /settle に渡すのは自分の項目で、買い手が送ってきた accepted は渡さない（受取先・金額を変えられない）。
// facilitator（kato9292929/x402-facilitator）に届かない・受け付けないときは、項目を 402 に載せない。
import { PAY_TO, SOLANA_NETWORK, USDC_ASSET } from "./x402-config";

export const ARBITRUM_NETWORK = "eip155:42161";
export const ARBITRUM_USDC_ASSET = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";

/** 入金の期限（秒）。買い手がウォレットで送って Arbitrum で確定するまで。 */
const DEPOSIT_WINDOW_S = 600;
/** 目安の上乗せ：1Click の Solana への出金手数料（0.010003 USDC）と、交換の手数料・値動きの余裕（1%）。正しい額は quote で決まる。 */
const WITHDRAW_FEE = 10_003n;
const SUPPORTED_TIMEOUT_MS = 3000;
const SETTLE_TIMEOUT_MS = 55_000;
/** quote は 1 回ごとに入金先を 1 つ作るので、買い手（IP）ごとに 1 分 5 回まで。全体の上限は facilitator が持つ。 */
const QUOTES_PER_MINUTE = 5;

type Obj = Record<string, unknown>;
export type NearIntentsEntry = {
  scheme: "exact";
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: Obj;
};

/** 自社の facilitator。NEAR_INTENTS_FACILITATOR_URL で差し替えられ、空文字を入れると NEAR Intents を止める。 */
const DEFAULT_FACILITATOR_URL = "https://x402-facilitator-seven.vercel.app";

function facilitatorUrl(): string | null {
  const v = (process.env.NEAR_INTENTS_FACILITATOR_URL ?? DEFAULT_FACILITATOR_URL).trim().replace(/\/$/, "");
  return v || null;
}

export const nearIntentsConfigured = () => facilitatorUrl() !== null;

/** 402 に載せる項目。amount は受け取る額（Solana USDC の最小単位）。 */
export function unquotedEntry(amount: string): NearIntentsEntry {
  const received = BigInt(amount);
  return {
    scheme: "exact",
    network: ARBITRUM_NETWORK,
    amount: String(((received + WITHDRAW_FEE) * 101n) / 100n),
    asset: ARBITRUM_USDC_ASSET,
    payTo: "x402:unresolved",
    maxTimeoutSeconds: DEPOSIT_WINDOW_S,
    extra: {
      assetTransferMethod: "transaction-proof",
      bindingMode: "instrument",
      assetDeliveryMethod: "near-intents",
      paymentFlow: "upfront",
      destination: { network: SOLANA_NETWORK, asset: USDC_ASSET, amount, recipient: PAY_TO },
    },
  };
}

// facilitator が受け付けるかの確認結果（インスタンス内で使い回す。受け付けるときは 1 時間、受け付けないときは 5 分）。
let check: { ok: boolean; at: number } | null = null;
export async function nearIntentsUsable(): Promise<boolean> {
  const url = facilitatorUrl();
  if (!url) return false;
  const now = Date.now();
  if (check && now - check.at < (check.ok ? 3_600_000 : 300_000)) return check.ok;
  let ok = false;
  try {
    const res = await fetch(`${url}/supported`, { cache: "no-store", signal: AbortSignal.timeout(SUPPORTED_TIMEOUT_MS) });
    const s = (await res.json()) as { kinds?: { x402Version?: number; scheme?: string; network?: string; extra?: Obj }[] };
    ok =
      res.ok &&
      !!s.kinds?.some((k) => k.x402Version === 2 && k.scheme === "exact" && k.network === ARBITRUM_NETWORK && !!k.extra?.["near-intents"]);
  } catch {
    ok = false;
  }
  if (!ok) console.warn("[near-intents] facilitator が受け付けないため、402 に載せない");
  check = { ok, at: now };
  return ok;
}

const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64");
const decode = (v: string): Obj | null => {
  try {
    const j = JSON.parse(Buffer.from(v, "base64").toString("utf8")) as unknown;
    return j && typeof j === "object" ? (j as Obj) : null;
  } catch {
    return null;
  }
};

/** 未払いの 402 の accepts の最後に項目を足す。PAYMENT-REQUIRED が読めなければそのまま返す。 */
export function withNearIntentsEntry(paymentRequired: string, entry: NearIntentsEntry): string {
  const pr = decode(paymentRequired);
  if (!pr || !Array.isArray(pr.accepts)) return paymentRequired;
  return encode({ ...pr, accepts: [...pr.accepts, entry] });
}

/** NEAR Intents の支払いヘッダなら中身を返す。ほかの払い方なら null（今までの処理に任せる）。 */
export function nearIntentsPayload(req: Request): Obj | null {
  const h = req.headers.get("payment-signature");
  const p = h ? decode(h) : null;
  const extra = (p?.accepted as { extra?: Obj } | undefined)?.extra;
  return extra?.assetDeliveryMethod === "near-intents" ? p : null;
}

const quotes = new Map<string, { minute: number; n: number }>();
function quoteAllowed(req: Request): boolean {
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const minute = Math.floor(Date.now() / 60_000);
  for (const [k, v] of quotes) if (v.minute !== minute) quotes.delete(k);
  const n = (quotes.get(ip)?.n ?? 0) + 1;
  quotes.set(ip, { minute, n });
  return n <= QUOTES_PER_MINUTE;
}

type Settled = { success?: boolean; errorReason?: string; network?: string; transaction?: string; extra?: Obj; [k: string]: unknown };

async function settle(paymentPayload: Obj, paymentRequirements: NearIntentsEntry): Promise<Settled | null> {
  try {
    const res = await fetch(`${facilitatorUrl()}/settle`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x402Version: 2, paymentPayload, paymentRequirements }),
      cache: "no-store",
      signal: AbortSignal.timeout(SETTLE_TIMEOUT_MS),
    });
    const j = (await res.json()) as Settled;
    if (res.ok && typeof j?.success === "boolean") return j;
    console.error("[near-intents] settle", res.status);
  } catch (e) {
    console.error("[near-intents] settle", (e as Error).message);
  }
  return null;
}

export type NearIntentsOutcome =
  | { kind: "paid"; receipt: string }
  /** 中身は返さない。headers は PAYMENT-REQUIRED か PAYMENT-RESPONSE。 */
  | { kind: "unpaid"; status: number; error: string; headers: Record<string, string> };

/** 売り手ログに残す tx。受取口座（Solana）に届いた方を使い、facilitator が返さなければ Arbitrum の入金。 */
export function receivedTx(receipt: string): string {
  const r = decode(receipt) as Settled | null;
  const delivered = r?.extra?.destinationTxHash;
  return typeof delivered === "string" && delivered ? delivered : (r?.transaction ?? "");
}

/** quote か入金済みの支払いを処理する。paid のときだけ呼び出し側が中身を返す。 */
export async function payNearIntents(
  req: Request,
  payload: Obj,
  opts: { amount: string; resource: string; description: string },
): Promise<NearIntentsOutcome> {
  const entry = unquotedEntry(opts.amount);
  const required = (accepts: NearIntentsEntry[], error: string) => ({
    "PAYMENT-REQUIRED": encode({ x402Version: 2, error, resource: { url: opts.resource, description: opts.description, mimeType: "application/json" }, accepts }),
  });
  const refuse = (error: string, status = 402, headers: Record<string, string> = required([entry], error)): NearIntentsOutcome => ({
    kind: "unpaid",
    status,
    error,
    headers,
  });

  const accepted = payload.accepted as { network?: unknown; asset?: unknown };
  if ((payload.resource as { url?: unknown } | undefined)?.url !== opts.resource) return refuse("resource_mismatch");
  if (accepted.network !== entry.network || String(accepted.asset).toLowerCase() !== entry.asset.toLowerCase()) return refuse("requirements_mismatch");

  if ((payload.payload as { type?: unknown } | undefined)?.type === "quote") {
    if (!quoteAllowed(req)) return refuse("rate_limited", 429, { "Retry-After": "60" });
    const s = await settle(payload, entry);
    if (!s) return refuse("payment_service_unavailable", 503, {});
    const q = s.extra ?? {};
    if (s.errorReason !== "requirements_unresolved" || typeof q.depositAddress !== "string" || typeof q.amountIn !== "string" || typeof q.operationToken !== "string") {
      return refuse(s.errorReason ?? "quote_failed");
    }
    const quoted: NearIntentsEntry = {
      ...entry,
      amount: q.amountIn,
      payTo: q.depositAddress,
      extra: { ...entry.extra, refundDeadline: q.refundDeadline, operationToken: q.operationToken },
    };
    return refuse("requirements_unresolved", 402, required([quoted], "Deposit the quoted amount, then retry with the transaction"));
  }

  const s = await settle(payload, entry);
  // 答えが分からないときは「まだ」として返す（買い手は同じ内容で送り直す。払い直しをさせない）。
  const result: Settled = s ?? {
    success: false,
    errorReason: "settlement_pending",
    network: entry.network,
    transaction: String((payload.payload as { transactionId?: unknown } | undefined)?.transactionId ?? ""),
    extra: { status: "FACILITATOR_UNAVAILABLE" },
  };
  const receipt = encode(result);
  if (result.success === true) return { kind: "paid", receipt };
  const error = result.errorReason ?? "payment_failed";
  // 途中のときはレシートだけを返す。新しい支払いを促す PAYMENT-REQUIRED は付けない。
  if (error === "settlement_pending") return refuse(error, 402, { "PAYMENT-RESPONSE": receipt, "Retry-After": "5" });
  return refuse(error, 402, { ...required([entry], error), "PAYMENT-RESPONSE": receipt });
}
