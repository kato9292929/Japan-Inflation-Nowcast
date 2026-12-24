import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// NEAR Intents（Arbitrum USDC → Solana USDC）の売り手側。facilitator は合成応答で、実決済はしない。
const solanaNet = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const payTo = "4s8XQC2WzRfgH8Xiep7ybnCW11VKRCMwxQF6jknx3VPf";
const resource = "https://jin.x402jp.com/api/jin/series";
const deposit = "0x4d3fe0d490c302FdBEA63a87f99Ba12f988eAd4F";
const tx = `0x${"ab".repeat(32)}`;

const facilitator = vi.hoisted(() => ({ getSupported: vi.fn(), verify: vi.fn(), settle: vi.fn() }));
vi.mock("@/lib/x402-server", async () => {
  const { x402ResourceServer } = await import("@x402/core/server");
  const { registerExactSvmScheme } = await import("@x402/svm/exact/server");
  const x402Server = new x402ResourceServer([facilitator]);
  registerExactSvmScheme(x402Server);
  return { x402Server, baseSupported: async () => false, x402MultiServer: () => x402Server };
});

let supported: boolean;
let answer: Record<string, unknown> | Error;
let settles: any[];

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  delete process.env.X402_RECIPIENT;
  vi.stubEnv("PUBLIC_BASE_URL", "https://jin.x402jp.com");
  vi.stubEnv("NEAR_INTENTS_FACILITATOR_URL", "https://fac.test/");
  supported = true;
  settles = [];
  answer = {
    success: false,
    errorReason: "requirements_unresolved",
    network: "eip155:42161",
    transaction: "",
    extra: { depositAddress: deposit, amountIn: "20062", refundDeadline: "2026-12-22T00:10:00Z", operationToken: "k1.1.mac" },
  };
  facilitator.getSupported.mockResolvedValue({
    kinds: [{ x402Version: 2, scheme: "exact", network: solanaNet, extra: { feePayer: "CjNFTjvBhbJJd2B5ePPMHRLx1ELZpa8dwQgGL727eKww" } }],
    extensions: [],
    signers: {},
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (String(url) === "https://fac.test/supported") {
      return Response.json({ kinds: supported ? [{ x402Version: 2, scheme: "exact", network: "eip155:42161", extra: { "near-intents": {} } }] : [] });
    }
    if (String(url) !== "https://fac.test/settle") throw new Error(`unexpected fetch ${url}`);
    settles.push(JSON.parse(String(init?.body)));
    if (answer instanceof Error) throw answer;
    return Response.json(answer);
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64");
const header = (res: Response, name: string) => {
  const v = res.headers.get(name);
  return v ? JSON.parse(Buffer.from(v, "base64").toString()) : null;
};
const get = async (payment?: unknown) =>
  (await import("@/app/api/jin/series/route")).GET(
    new NextRequest(resource, { headers: payment ? { "PAYMENT-SIGNATURE": enc(payment) } : {} }),
  );
const entryOf = async () => header(await get(), "PAYMENT-REQUIRED").accepts.at(-1);
const pay = (accepted: any, payload: unknown, url = resource) => ({ x402Version: 2, resource: { url }, accepted, payload });
const quote = { type: "quote", refundTo: "0x2527D02599Ba641c19Fea793Cd0f9A6e8457c317" };

it("facilitator が受け付けるときだけ、Solana の項目の後ろに入金先未定の項目を足す", async () => {
  const pr = header(await get(), "PAYMENT-REQUIRED");
  expect(pr.accepts.map((a: any) => a.network)).toEqual([solanaNet, "eip155:42161"]);
  expect(pr.accepts[0]).toMatchObject({ payTo, amount: "10000" });
  expect(pr.accepts[1]).toMatchObject({
    scheme: "exact",
    payTo: "x402:unresolved",
    extra: {
      assetTransferMethod: "transaction-proof",
      bindingMode: "instrument",
      assetDeliveryMethod: "near-intents",
      paymentFlow: "upfront",
      destination: { network: solanaNet, asset: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "10000", recipient: payTo },
    },
  });

  for (const off of [() => (supported = false), () => vi.stubEnv("NEAR_INTENTS_FACILITATOR_URL", "")]) {
    vi.resetModules();
    off();
    expect(header(await get(), "PAYMENT-REQUIRED").accepts.map((a: any) => a.network)).toEqual([solanaNet]);
  }
});

it("URL の設定がなければ自社の facilitator を使う", async () => {
  vi.stubEnv("NEAR_INTENTS_FACILITATOR_URL", undefined);
  vi.resetModules();
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL) => (urls.push(String(u)), Response.json({ error: "not set up" }, { status: 503 }))));
  const { nearIntentsUsable } = await import("@/lib/near-intents");
  expect(await nearIntentsUsable()).toBe(false);
  expect(urls).toEqual(["https://x402-facilitator-seven.vercel.app/supported"]);
});

it("quote には入金先と金額を入れた 2 回目の 402 を返し、中身もレシートも返さない", async () => {
  const entry = await entryOf();
  const res = await get(pay(entry, quote));
  expect(res.status).toBe(402);
  expect(res.headers.get("PAYMENT-RESPONSE")).toBeNull();
  expect(await res.json()).toEqual({ error: "requirements_unresolved" });
  const pr = header(res, "PAYMENT-REQUIRED");
  expect(pr.resource.url).toBe(resource);
  expect(pr.accepts).toEqual([
    { ...entry, payTo: deposit, amount: "20062", extra: { ...entry.extra, refundDeadline: "2026-12-22T00:10:00Z", operationToken: "k1.1.mac" } },
  ]);
});

it("facilitator には買い手の accepted ではなく自分の項目を渡す", async () => {
  const entry = await entryOf();
  const forged = { ...entry, extra: { ...entry.extra, destination: { ...entry.extra.destination, amount: "1", recipient: "attacker" } } };
  await get(pay(forged, quote));
  expect(settles[0].paymentRequirements).toEqual(entry);
});

it("settle が成功したときだけ中身を返す", async () => {
  const entry = await entryOf();
  answer = { success: true, network: "eip155:42161", transaction: tx, payer: "0x1", amount: "20062", extra: { destinationTxHash: "sol" } };
  const res = await get(pay({ ...entry, payTo: deposit, amount: "20062" }, { transactionId: tx }));
  expect(res.status).toBe(200);
  expect(header(res, "PAYMENT-RESPONSE")).toEqual(answer);
  expect((await res.json()).series.length).toBeGreaterThan(0);
  expect(facilitator.verify).not.toHaveBeenCalled();
});

it("途中と、facilitator の答えが分からないときは、レシートだけを返す", async () => {
  const entry = await entryOf();
  for (const a of [{ success: false, errorReason: "settlement_pending", network: "eip155:42161", transaction: tx, extra: { status: "PROCESSING" } }, new Error("timeout")]) {
    answer = a;
    const res = await get(pay(entry, { transactionId: tx }));
    expect(res.status).toBe(402);
    expect(res.headers.get("PAYMENT-REQUIRED")).toBeNull();
    expect(header(res, "PAYMENT-RESPONSE")).toMatchObject({ success: false, errorReason: "settlement_pending", transaction: tx });
    expect(await res.json()).toEqual({ error: "settlement_pending" });
  }
});

it("失敗（返金など）は中身を返さず、状態を伝える", async () => {
  const entry = await entryOf();
  answer = { success: false, errorReason: "invalid_exact_near_intents_payment_failed", network: "eip155:42161", transaction: "", extra: { status: "REFUNDED" } };
  const res = await get(pay(entry, { transactionId: tx }));
  expect(res.status).toBe(402);
  expect(header(res, "PAYMENT-RESPONSE").extra.status).toBe("REFUNDED");
});

it("別の URL 宛ての支払いは facilitator に送らず断る", async () => {
  const entry = await entryOf();
  const res = await get(pay(entry, quote, "https://jin.x402jp.com/api/jin/movers"));
  expect(res.status).toBe(402);
  expect(settles).toHaveLength(0);
});

it("quote は買い手ごとに 1 分 5 回まで", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-22T00:00:10Z"), toFake: ["Date"] });
  try {
    const entry = await entryOf();
    for (let i = 0; i < 5; i++) expect((await get(pay(entry, quote))).status).toBe(402);
    expect((await get(pay(entry, quote))).status).toBe(429);
    expect(settles).toHaveLength(5);
  } finally {
    vi.useRealTimers();
  }
});

it("402 に載せられない間でも、入金済みの再送は処理する", async () => {
  const entry = await entryOf();
  vi.resetModules();
  supported = false;
  answer = { success: true, network: "eip155:42161", transaction: tx, extra: {} };
  expect((await get(pay(entry, { transactionId: tx }))).status).toBe(200);
});

it("売り手ログには Solana に届いた tx を残す", async () => {
  const { receivedTx } = await import("@/lib/near-intents");
  expect(receivedTx(enc({ success: true, transaction: tx, extra: { destinationTxHash: "sol" } }))).toBe("sol");
  expect(receivedTx(enc({ success: true, transaction: tx, extra: {} }))).toBe(tx);
});
