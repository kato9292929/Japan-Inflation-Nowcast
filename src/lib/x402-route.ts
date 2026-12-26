// route ラッパ（OSD PR #16 と同型）。未払いも支払い済みも withX402 に委譲する。
// self-build（手組み accepts / 手組み feePayer / 手組み verify・settle）は撤去。
// withX402 が top-level x402Version:2 + PAYMENT-REQUIRED ヘッダ + v2 CAIP-2 leg（amount）
// + live feePayer を出す。
//
// JIN の有料 API（series・movers・brief・brief/{item}）は、1 つの 402 で 3 通りの払い方を出す：
//   - x402 の accepts に Solana USDC（今までと同じ payTo・facilitator）
//   - Base USDC（X402_BASE_RECIPIENT があるときだけ。facilitator は PayAI）
//   - 同じ 402 に WWW-Authenticate: L402（phoenixd・macaroon の設定と sats の価格があるときだけ）
// 片方の不調でエンドポイント全体を落とさない：Base の facilitator に届かなければ Solana だけの 402 で
// やり直し、phoenixd に届かなければ L402 を付けない。公的 CPI（/api/inflation/*）は Solana だけのまま。
import type { PaymentOption } from "@x402/core/http";
import type { RouteConfig, x402ResourceServer } from "@x402/core/server";
import { withX402 } from "@x402/next";
import { NextRequest, NextResponse } from "next/server";
import { baseSupported, x402MultiServer, x402Server } from "./x402-server";
import {
  BASE_NETWORK,
  BASE_USDC_ASSET,
  basePayTo,
  PAY_TO,
  PUBLIC_BASE_URL,
  SOLANA_NETWORK,
  USDC_ASSET,
} from "./x402-config";
import { priceToAtomic, recordSale, settledTx } from "./sales-log";
import { withDeliveryReceipts } from "@x402jp/delivery-receipt-seller";
import { receiptSeller } from "./receipts";
import { alreadyDelivered, claimDelivery } from "./delivery-once";
import { hasL402Authorization, l402Challenge, l402Configured, verifyL402, type L402Scope } from "./l402";
import { nearIntentsConfigured, nearIntentsPayload, nearIntentsUsable, payNearIntents, receivedTx, unquotedEntry, withNearIntentsEntry } from "./near-intents";
import { l402PriceSats, type L402PriceKey } from "./jin-prices";

export type L402Options = {
  /** sats の価格を読む環境変数。未設定なら L402 を出さない。 */
  priceKey: L402PriceKey;
  /** macaroon の caveat に入れる path・週。 */
  scope: (req: NextRequest) => L402Scope;
  /** 請求書の description（項目 ID と週を入れる）。 */
  invoiceDescription: (req: NextRequest) => string;
};

export type PaywallOptions = {
  price: string;
  description: string;
  resourcePath: string;
  /** Base USDC を accepts に並べる（X402_BASE_RECIPIENT があるときだけ実際に出る）。 */
  base?: boolean;
  /** Arbitrum USDC で払い Solana USDC で受け取る NEAR Intents を accepts に足す（facilitator が受け付けるときだけ出る）。 */
  nearIntents?: boolean;
  /** 同じ 402 に L402 を足す。 */
  l402?: L402Options;
};

/** L402 で通ったときだけ、macaroon の週をハンドラに渡す（?week が無い再送で、払った週を返すため）。 */
export type PaidContext = { method: "x402" | "l402"; week?: string };
type Handler = (req: NextRequest, ctx?: PaidContext) => Promise<NextResponse> | NextResponse;

function solanaOption(price: string, resource: string): PaymentOption {
  return { scheme: "exact", network: SOLANA_NETWORK, payTo: PAY_TO, price, extra: { resource } };
}

function baseOption(price: string, resource: string, payTo: string): PaymentOption {
  return { scheme: "exact", network: BASE_NETWORK, payTo, price, extra: { resource } };
}

// price は Money 文字列（"$0.02"）。amount/feePayer は書かない＝SDK が getSupported から入れる。
function routeConfig(accepts: PaymentOption[], description: string, resource: string): RouteConfig {
  return { accepts, description, resource };
}

// CORS。PAYMENT-REQUIRED / PAYMENT-RESPONSE / WWW-Authenticate を expose（クライアントがヘッダを読めるように）。
export function corsHeaders(): Record<string, string> {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
    "access-control-allow-headers":
      "Content-Type, Authorization, X-PAYMENT, PAYMENT-SIGNATURE, X-Payment-Refetch, X-Payment-Refetch-Proof, Poppy-Session, Poppy-Version, Poppy-Extensions",
    "access-control-expose-headers":
      "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE, X-Delivery-Receipt, WWW-Authenticate",
  };
}

export function corsPreflight(): NextResponse {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}

function applyCors(res: NextResponse): NextResponse {
  for (const [k, v] of Object.entries(corsHeaders())) res.headers.set(k, v);
  return res;
}

/** 有料の 200 は CDN・中間のキャッシュに載せない（払っていない人に同じ本文が配られないように）。 */
function noStoreIfPaid(res: NextResponse): NextResponse {
  if (res.status === 200 || res.status === 409) res.headers.set("cache-control", "no-store");
  return res;
}

const asNext = (req: Request): NextRequest => (req instanceof NextRequest ? req : new NextRequest(req));
const toNext = (res: Response): NextResponse =>
  res instanceof NextResponse ? res : new NextResponse(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });

/** 支払いヘッダ（v2 PAYMENT-SIGNATURE / v1 X-PAYMENT）、または Delivery Receipt の再取得ヘッダのネットワーク。 */
function paidNetwork(req: Request): string | null {
  const h = req.headers.get("payment-signature") ?? req.headers.get("x-payment") ?? req.headers.get("x-payment-refetch");
  if (!h) return null;
  try {
    const j = JSON.parse(Buffer.from(h, "base64").toString("utf8")) as {
      network?: unknown;
      accepted?: { network?: unknown };
    };
    const n = j.accepted?.network ?? j.network;
    return typeof n === "string" ? n : "unknown";
  } catch {
    return "unknown";
  }
}

type Runner = (req: Request) => Promise<Response>;

function makeRunner(
  handler: Handler,
  server: x402ResourceServer,
  accepts: PaymentOption[],
  opts: PaywallOptions,
): { solana: () => Runner; base: () => Runner } {
  const resource = `${PUBLIC_BASE_URL}${opts.resourcePath}`;
  const wrapped = withX402(
    async (req: NextRequest) => handler(req, { method: "x402" }),
    routeConfig(accepts, opts.description, resource),
    server,
    undefined, // paywallConfig
    undefined, // paywall
    true, // syncFacilitatorOnStart（false だと facilitator 未init → 500/空）
  );
  // 決済が成立した 200 は、取引署名を先に登録した 1 本だけが本文を返す。記録（レシート）と売り手ログもその 1 本だけ。
  const once = (network: string): Runner => async (req) => {
    const res = await wrapped(asNext(req));
    const settled = res.headers.get("payment-response");
    const tx = settledTx(settled);
    if (res.status !== 200 || !tx || (await claimDelivery(network, tx))) return res;
    const refused = alreadyDelivered(req, tx, resource);
    refused.headers.set("PAYMENT-RESPONSE", settled!);
    return refused;
  };
  // Delivery Receipt: settle 成功の 200 は本文を記録してからレシートを付けて返す。
  // X-Payment-Refetch 付きの再取得は withX402 を通さない（verify/settle を走らせない）。
  // レシートは支払ったネットワークの条件で作るので、Solana 用と Base 用を分けて持つ。
  // 初回の要求で作る（ビルド時やテストの import で鍵を要求しない。起動時の確認は src/instrumentation.ts）。
  const amount = priceToAtomic(opts.price);
  const make = (requirement: { network: string; payTo: string; asset: string; amount: string }): Runner =>
    withDeliveryReceipts(receiptSeller(), {
      paywalled: once(requirement.network),
      handler: async (req) => handler(asNext(req), { method: "x402" }),
      resource,
      requirement,
    });
  let solana: Runner | null = null;
  let base: Runner | null = null;
  return {
    solana: () => (solana ??= make({ network: SOLANA_NETWORK, payTo: PAY_TO, asset: USDC_ASSET, amount })),
    base: () => (base ??= make({ network: BASE_NETWORK, payTo: basePayTo() ?? "", asset: BASE_USDC_ASSET, amount })),
  };
}

// Base を載せてよいかの確認結果（インスタンス内で使い回す。受け付けるときは 1 時間、受け付けないときは 5 分）。
let baseCheck: { ok: boolean; at: number } | null = null;
async function baseUsable(): Promise<boolean> {
  const now = Date.now();
  if (baseCheck && now - baseCheck.at < (baseCheck.ok ? 3_600_000 : 300_000)) return baseCheck.ok;
  let ok = false;
  try {
    ok = await baseSupported();
  } catch {
    ok = false;
  }
  if (!ok) console.warn("[x402] facilitator が Base を受け付けないため、Solana だけで応答する");
  baseCheck = { ok, at: now };
  return ok;
}

/** テスト用：Base の確認結果を捨てる。 */
export function resetBaseCheck() {
  baseCheck = null;
}

export function withPaywall(handler: Handler, opts: PaywallOptions) {
  const resource = `${PUBLIC_BASE_URL}${opts.resourcePath}`;
  const solanaOnly = makeRunner(handler, x402Server, [solanaOption(opts.price, resource)], opts);
  let multi: ReturnType<typeof makeRunner> | null = null;
  const multiRunner = (payTo: string) =>
    (multi ??= makeRunner(
      handler,
      x402MultiServer(),
      [solanaOption(opts.price, resource), baseOption(opts.price, resource, payTo)],
      opts,
    ));

  async function runX402(req: NextRequest): Promise<NextResponse> {
    const basePay = opts.base ? basePayTo() : null;
    const network = paidNetwork(req);
    // Base の受取先が無い、または facilitator が Base を受け付けないときは Solana だけ（Base で払った要求も
    // Solana だけのサーバで処理し、402 で返る）。
    if (!basePay || !(await baseUsable())) return toNext(await solanaOnly.solana()(req));
    const m = multiRunner(basePay);
    const res = toNext(await (network === BASE_NETWORK ? m.base() : m.solana())(req));
    // Base を並べたサーバが決済層で失敗したら（PayAI に届かない等）、Solana だけでやり直す。
    // 未払いの要求と Solana の支払いだけ。Base で払った要求は Solana ではやり直さない。
    const failed = !settledTx(res.headers.get("payment-response")) && (res.status === 500 || res.status === 502);
    if (failed && network !== BASE_NETWORK) {
      console.warn("[x402] Base を並べた 402 が作れないため、Solana だけで応答する", res.status);
      return toNext(await solanaOnly.solana()(req));
    }
    return res;
  }

  async function runNearIntents(req: NextRequest, payload: Record<string, unknown>): Promise<NextResponse> {
    const amount = priceToAtomic(opts.price);
    const r = await payNearIntents(req, payload, { amount, resource, description: opts.description });
    if (r.kind === "unpaid") return NextResponse.json({ error: r.error }, { status: r.status, headers: r.headers });
    await logSale(receivedTx(r.receipt), amount);
    // ハンドラが失敗しても、払った証拠（レシート）は必ず返す。
    let res: NextResponse;
    try {
      res = toNext(await handler(req, { method: "x402" }));
    } catch (e) {
      console.error("[near-intents] 支払い後の応答に失敗", e);
      res = NextResponse.json({ error: "internal_error" }, { status: 500 });
    }
    res.headers.set("PAYMENT-RESPONSE", r.receipt);
    return res;
  }

  /** 未払いの 402 に NEAR Intents の項目を足す。 */
  async function addNearIntents(res: NextResponse): Promise<NextResponse> {
    const required = res.headers.get("payment-required");
    if (!opts.nearIntents || res.status !== 402 || !required || !(await nearIntentsUsable())) return res;
    res.headers.set("PAYMENT-REQUIRED", withNearIntentsEntry(required, unquotedEntry(priceToAtomic(opts.price))));
    return res;
  }

  // settle に成功したら売り手ログに1件記録する（記録に失敗しても応答は返す）
  async function logSale(tx: string, amount: string): Promise<void> {
    try {
      await recordSale({ tx_signature: tx, endpoint: resource, amount, time_utc: new Date().toISOString() });
    } catch (e) {
      console.error("[sales-log] 記録に失敗", tx, e);
    }
  }

  async function addL402(req: NextRequest, res: NextResponse): Promise<NextResponse> {
    if (res.status !== 402 || !opts.l402) return res;
    const sats = l402PriceSats(opts.l402.priceKey);
    if (!sats || !l402Configured()) return res;
    const challenge = await l402Challenge(opts.l402.scope(req), sats, opts.l402.invoiceDescription(req));
    if (challenge) res.headers.set("www-authenticate", challenge);
    return res;
  }

  return async (req: NextRequest): Promise<NextResponse> => {
    if (req.method === "OPTIONS") return corsPreflight();

    // L402 の再送：確かめて通れば本体を返す。通らなければ（無効・使用済み）新しいチャレンジつきの 402。
    let l402Failure: string | null = null;
    if (opts.l402 && hasL402Authorization(req) && l402PriceSats(opts.l402.priceKey) && l402Configured()) {
      const scope = opts.l402.scope(req);
      const result = await verifyL402(req, scope.path, new URL(req.url).searchParams.get("week"));
      if (result.ok) return noStoreIfPaid(applyCors(toNext(await handler(req, { method: "l402", week: result.week }))));
      l402Failure = result.reason;
    }

    // NEAR Intents の quote と入金済みの再送。withX402 は通さず、facilitator の /settle が成功したときだけ本体を返す。
    // 入金済みの人を断らないよう、402 に載せるかの確認（nearIntentsUsable）は通さない。
    const near = opts.nearIntents ? nearIntentsPayload(req) : null;
    if (near && nearIntentsConfigured()) return noStoreIfPaid(applyCors(await runNearIntents(req, near)));

    // 未払い→402(v2ヘッダ)・支払い済→verify/settle、両方 withX402 が担当。
    const res = await runX402(req);
    const tx = settledTx(res.headers.get("payment-response"));
    // @x402/next 2.29 以降は facilitator の初期化失敗などを例外にせず 500 / 502 で返す。
    // 未決済のまま決済層が失敗した応答は、以前と同じ 503 payment_service_unavailable に揃える
    // （無料で中身を返さない・settle しない）。各ハンドラ自身は 500 / 502 を返さない。
    if (!tx && (res.status === 500 || res.status === 502)) {
      return applyCors(NextResponse.json({ error: "payment_service_unavailable" }, { status: 503 }));
    }
    if (tx && res.status !== 409) await logSale(tx, priceToAtomic(opts.price));
    const out = await addL402(req, await addNearIntents(res));
    if (l402Failure && out.status === 402) out.headers.set("x-l402-error", l402Failure);
    return noStoreIfPaid(applyCors(out));
  };
}

/** 公的 CPI（/api/inflation/*）用の旧名。base・l402 を渡さなければ Solana だけ。 */
export const withSolanaOnlyPaywall = withPaywall;

/** L402 を今出せるときだけ { price_sats } を返す（出せないときは項目ごと載せない）。 */
export function l402PriceField(key: L402PriceKey): { price_sats?: number } {
  const sats = l402PriceSats(key);
  return sats && l402Configured() ? { price_sats: sats } : {};
}

/** 今この設定で出せる払い方（discovery・OpenAPI・項目一覧用。設定があるものだけ）。 */
export function paymentMethods(opts: { base?: boolean; l402PriceKey?: L402PriceKey }) {
  const methods: Record<string, unknown>[] = [
    { method: "x402", network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO, label: "USDC on Solana" },
  ];
  const basePay = opts.base ? basePayTo() : null;
  if (basePay) methods.push({ method: "x402", network: BASE_NETWORK, asset: BASE_USDC_ASSET, payTo: basePay, label: "USDC on Base" });
  const sats = opts.l402PriceKey ? l402PriceSats(opts.l402PriceKey) : null;
  if (sats && l402Configured()) methods.push({ method: "l402", network: "lightning", price_sats: sats, label: "Lightning (L402)" });
  return methods;
}
