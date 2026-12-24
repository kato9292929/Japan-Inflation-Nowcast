import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// 週次の整理の項目別販売と、1 つの 402 に並ぶ 3 通りの払い方（Solana USDC・Base USDC・L402）。
// facilitator と phoenixd は合成応答。実決済・実請求書は使わない。
const solanaNet = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const baseNet = "eip155:8453";
const feePayer = "CjNFTjvBhbJJd2B5ePPMHRLx1ELZpa8dwQgGL727eKww";
const baseRecipient = "0x1111111111111111111111111111111111111111";
const solanaPayTo = "4s8XQC2WzRfgH8Xiep7ybnCW11VKRCMwxQF6jknx3VPf";

const state = vi.hoisted(() => ({ baseSupported: true }));
const facilitator = vi.hoisted(() => ({ getSupported: vi.fn(), verify: vi.fn(), settle: vi.fn() }));

vi.mock("@/lib/x402-server", async () => {
  const { x402ResourceServer } = await import("@x402/core/server");
  const { registerExactSvmScheme } = await import("@x402/svm/exact/server");
  const { registerExactEvmScheme } = await import("@x402/evm/exact/server");
  const x402Server = new x402ResourceServer([facilitator]);
  registerExactSvmScheme(x402Server);
  let multi: InstanceType<typeof x402ResourceServer> | null = null;
  return {
    x402Server,
    baseSupported: async () => {
      const s = await facilitator.getSupported();
      return s.kinds.some((k: { network: string }) => k.network === "eip155:8453");
    },
    x402MultiServer: () => {
      if (multi) return multi;
      multi = new x402ResourceServer([facilitator]);
      registerExactSvmScheme(multi);
      registerExactEvmScheme(multi);
      return multi;
    },
  };
});

type Invoice = { preimage: string; paymentHash: string };
let invoices: Invoice[] = [];
let phoenixdUp = true;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  delete process.env.X402_RECIPIENT;
  vi.stubEnv("PUBLIC_BASE_URL", "https://jin.x402jp.com");
  vi.stubEnv("NEAR_INTENTS_FACILITATOR_URL", ""); // NEAR Intents は near-intents.test.ts で確かめる
  state.baseSupported = true;
  facilitator.getSupported.mockImplementation(async () => ({
    kinds: [
      { x402Version: 2, scheme: "exact", network: solanaNet, extra: { feePayer } },
      ...(state.baseSupported ? [{ x402Version: 2, scheme: "exact", network: baseNet }] : []),
    ],
    extensions: [],
    signers: { [solanaNet]: [feePayer] },
  }));
  invoices = [];
  phoenixdUp = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (!u.startsWith("https://phoenixd.test/")) throw new Error(`unexpected fetch ${u}`);
    if (!phoenixdUp) throw new Error("ECONNREFUSED");
    expect(u).toBe("https://phoenixd.test/createinvoice");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Basic ${Buffer.from(":limited-pw").toString("base64")}`);
    const preimage = randomBytes(32).toString("hex");
    const paymentHash = createHash("sha256").update(Buffer.from(preimage, "hex")).digest("hex");
    invoices.push({ preimage, paymentHash });
    const desc = new URLSearchParams(String(init?.body)).get("description");
    return new Response(JSON.stringify({ amountSat: 100, paymentHash, serialized: `lnbc1u1fake${invoices.length}`, desc }), {
      headers: { "content-type": "application/json" },
    });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function enableBase() {
  vi.stubEnv("X402_BASE_RECIPIENT", baseRecipient);
}
function enableL402() {
  vi.stubEnv("PHOENIXD_URL", "https://phoenixd.test");
  vi.stubEnv("PHOENIXD_PASSWORD", "limited-pw");
  vi.stubEnv("L402_MACAROON_SECRET", "test-secret-test-secret-test-secret-0123");
  vi.stubEnv("L402_REPLAY_STORE", "memory");
  vi.stubEnv("L402_PRICE_SATS_BRIEF_ITEM", "100");
}

const itemRoute = () => import("@/app/api/jin/brief/[item]/route");
const ctx = (item: string) => ({ params: Promise.resolve({ item }) });
const get = async (item: string, query = "", headers?: HeadersInit) =>
  (await itemRoute()).GET(new NextRequest(`https://jin.x402jp.com/api/jin/brief/${item}${query}`, { headers }), ctx(item));
const accepts = (res: Response) =>
  JSON.parse(Buffer.from(res.headers.get("PAYMENT-REQUIRED")!, "base64").toString()).accepts as Record<string, unknown>[];

it("項目一覧は無料で、9 項目の URL・価格・払える方法を返す", async () => {
  const route = await import("@/app/api/jin/brief/items/route");
  const res = await route.GET(new Request("https://jin.x402jp.com/api/jin/brief/items"));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.week_of).toBe("2026-12-14");
  expect(body.items.map((i: { id: string }) => i.id)).toEqual([
    "bankruptcy", "household", "cgpi", "rice", "vegetables", "tankan", "consumption-tax", "jin-relation", "calendar",
  ]);
  expect(body.items[2]).toMatchObject({ url: "https://jin.x402jp.com/api/jin/brief/cgpi", price: "$0.01" });
  expect(body.all_items).toMatchObject({ url: "https://jin.x402jp.com/api/jin/brief", price: "$0.05" });
  expect(body.item_payment_methods.map((m: { label: string }) => m.label)).toEqual(["USDC on Solana"]);
  expect(facilitator.getSupported).not.toHaveBeenCalled();
});

it("無い項目・無い週は 404 で、402 を出さない（課金しない）", async () => {
  for (const [item, q, error] of [
    ["nope", "", "item_not_found"],
    ["cgpi", "?week=2026-12-07", "week_not_found"],
    ["cgpi", "?week=x", "week_not_found"],
  ]) {
    const res = await get(item, q);
    expect(res.status).toBe(404);
    expect(res.headers.get("PAYMENT-REQUIRED")).toBeNull();
    expect((await res.json()).error).toBe(error);
  }
  const brief = await import("@/app/api/jin/brief/route");
  const res = await brief.GET(new NextRequest("https://jin.x402jp.com/api/jin/brief?week=2026-01-01"));
  expect(res.status).toBe(404);
});

it("Base の受取先が無ければ Solana だけ。あれば Solana と Base を同額で並べる", async () => {
  let res = await get("cgpi");
  expect(res.status).toBe(402);
  expect(accepts(res).map((a) => a.network)).toEqual([solanaNet]);
  expect(res.headers.get("www-authenticate")).toBeNull();

  vi.resetModules();
  enableBase();
  res = await get("cgpi");
  expect(res.status).toBe(402);
  const [sol, base] = accepts(res);
  expect(sol).toMatchObject({ network: solanaNet, payTo: solanaPayTo, amount: "10000" });
  expect(base).toMatchObject({
    network: baseNet,
    payTo: baseRecipient,
    amount: "10000",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  });
  expect((base.extra as Record<string, unknown>).name).toBeTruthy();

  const all = await (await import("@/app/api/jin/brief/route")).GET(new NextRequest("https://jin.x402jp.com/api/jin/brief"));
  expect(accepts(all).map((a) => [a.network, a.amount])).toEqual([[solanaNet, "50000"], [baseNet, "50000"]]);
});

it("Base の facilitator が使えないときは Base だけを外し、Solana の 402 は出す", async () => {
  enableBase();
  state.baseSupported = false;
  const res = await get("vegetables");
  expect(res.status).toBe(402);
  expect(accepts(res).map((a) => a.network)).toEqual([solanaNet]);
});

it("L402：402 に請求書と macaroon を足し、正しい preimage で 200、使用済み・無効な preimage は 402", async () => {
  enableBase();
  enableL402();
  const res = await get("cgpi");
  expect(res.status).toBe(402);
  expect(accepts(res)).toHaveLength(2);
  const challenge = res.headers.get("www-authenticate")!;
  const m = /^L402 macaroon="([^"]+)", invoice="([^"]+)"$/.exec(challenge);
  expect(m).toBeTruthy();
  expect(m![2]).toBe("lnbc1u1fake1");
  const fetchMock = vi.mocked(fetch);
  expect(new URLSearchParams(String(fetchMock.mock.calls[0][1]?.body)).get("description")).toBe("JIN brief cgpi 2026-12-14");
  expect(new URLSearchParams(String(fetchMock.mock.calls[0][1]?.body)).get("amountSat")).toBe("100");
  const { preimage } = invoices[0];

  // 無効な preimage
  let r = await get("cgpi", "", { authorization: `L402 ${m![1]}:${"0".repeat(64)}` });
  expect(r.status).toBe(402);
  expect(r.headers.get("x-l402-error")).toBe("preimage_mismatch");

  // 別の項目に使い回し
  r = await get("rice", "", { authorization: `L402 ${m![1]}:${preimage}` });
  expect(r.status).toBe(402);
  expect(r.headers.get("x-l402-error")).toBe("path_mismatch");

  // 正しい preimage → 200（x402 の facilitator は呼ばない）
  r = await get("cgpi", "", { authorization: `L402 ${m![1]}:${preimage}` });
  expect(r.status).toBe(200);
  const body = await r.json();
  expect(body.item_id).toBe("cgpi");
  expect(body.week_of).toBe("2026-12-14");
  expect(body.item.figures[0]).toMatchObject({ verification: "primary_checked" });
  expect(facilitator.verify).not.toHaveBeenCalled();
  expect(facilitator.settle).not.toHaveBeenCalled();

  // 同じ preimage の 2 回目
  r = await get("cgpi", "", { authorization: `L402 ${m![1]}:${preimage}` });
  expect(r.status).toBe(402);
  expect(r.headers.get("x-l402-error")).toBe("preimage_already_used");
  expect(r.headers.get("www-authenticate")).toMatch(/^L402 macaroon="/);

  // 署名を改ざんした macaroon
  const { decodeMacaroon, encodeMacaroon } = await import("@/lib/l402");
  const mac = decodeMacaroon(m![1])!;
  const forged = encodeMacaroon({ ...mac, caveats: mac.caveats.map((c) => (c.startsWith("path=") ? "path=/api/jin/brief/rice" : c)) });
  r = await get("rice", "", { authorization: `L402 ${forged}:${preimage}` });
  expect(r.headers.get("x-l402-error")).toBe("bad_signature");
});

it("L402：期限切れの macaroon は通らない", async () => {
  enableL402();
  const { l402Challenge, verifyL402 } = await import("@/lib/l402");
  const t0 = Date.UTC(2026, 11, 14);
  const challenge = (await l402Challenge({ path: "/api/jin/brief/cgpi", week: "2026-12-14" }, 100, "x", t0))!;
  const mac = /macaroon="([^"]+)"/.exec(challenge)![1];
  const req = new Request("https://jin.x402jp.com/api/jin/brief/cgpi", {
    headers: { authorization: `L402 ${mac}:${invoices[0].preimage}` },
  });
  expect(await verifyL402(req, "/api/jin/brief/cgpi", null, t0 + 601_000)).toEqual({ ok: false, reason: "expired" });
  expect(await verifyL402(req, "/api/jin/brief/cgpi", "2026-12-07", t0)).toEqual({ ok: false, reason: "week_mismatch" });
  expect(await verifyL402(req, "/api/jin/brief/cgpi", null, t0)).toMatchObject({ ok: true, week: "2026-12-14" });
});

it("phoenixd に届かないときは L402 だけを外し、x402 の 402 は出す", async () => {
  enableL402();
  phoenixdUp = false;
  const res = await get("cgpi");
  expect(res.status).toBe(402);
  expect(accepts(res).map((a) => a.network)).toEqual([solanaNet]);
  expect(res.headers.get("www-authenticate")).toBeNull();
});

it("使い回しの記録先が無ければ L402 を出さない", async () => {
  enableL402();
  vi.stubEnv("L402_REPLAY_STORE", "");
  const res = await get("cgpi");
  expect(res.status).toBe(402);
  expect(res.headers.get("www-authenticate")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("series・movers も同じ 402（Solana と Base、L402）を返す", async () => {
  enableBase();
  enableL402();
  vi.stubEnv("L402_PRICE_SATS_SERIES", "20");
  vi.stubEnv("L402_PRICE_SATS_MOVERS", "40");
  for (const [path, amount] of [["series", "10000"], ["movers", "20000"]] as const) {
    const mod = path === "series" ? await import("@/app/api/jin/series/route") : await import("@/app/api/jin/movers/route");
    const res = await mod.GET(new NextRequest(`https://jin.x402jp.com/api/jin/${path}`));
    expect(res.status).toBe(402);
    expect(accepts(res).map((a) => [a.network, a.amount])).toEqual([[solanaNet, amount], [baseNet, amount]]);
    expect(res.headers.get("www-authenticate")).toMatch(/^L402 macaroon="[^"]+", invoice="lnbc/);
  }
  const fetchMock = vi.mocked(fetch);
  expect(fetchMock.mock.calls.map((c) => new URLSearchParams(String(c[1]?.body)).get("amountSat"))).toEqual(["20", "40"]);
});

it("discovery・OpenAPI は設定がそろった払い方だけを載せる", async () => {
  let d = await (await (await import("@/app/.well-known/x402.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/x402.json"))).json();
  let cgpi = d.endpoints.find((e: { resource: string }) => e.resource.endsWith("/api/jin/brief/cgpi"));
  expect(cgpi.payment_methods.map((m: { label: string }) => m.label)).toEqual(["USDC on Solana"]);

  vi.resetModules();
  enableBase();
  enableL402();
  d = await (await (await import("@/app/.well-known/x402.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/x402.json"))).json();
  cgpi = d.endpoints.find((e: { resource: string }) => e.resource.endsWith("/api/jin/brief/cgpi"));
  expect(cgpi).toMatchObject({ price: "$0.01", price_sats: 100 });
  expect(cgpi.payment_methods.map((m: { label: string }) => m.label)).toEqual(["USDC on Solana", "USDC on Base", "Lightning (L402)"]);
  const series = d.endpoints.find((e: { resource: string }) => e.resource.endsWith("/api/jin/series"));
  expect(series.payment_methods.map((m: { label: string }) => m.label)).toEqual(["USDC on Solana", "USDC on Base"]);

  const o = await (await (await import("@/app/openapi.json/route")).GET(new Request("https://jin.x402jp.com/openapi.json"))).json();
  const x = o.paths["/api/jin/brief/{item}"].get["x-x402"];
  expect(x.accepts.map((a: { network: string }) => a.network)).toEqual([solanaNet, baseNet]);
  expect(x.l402).toEqual({ price_sats: 100 });
  expect(o.paths["/api/jin/brief/{item}"].get.parameters[0].schema.enum).toContain("jin-relation");
});

it("jin-relation は直した書き方と JIN の最新値を返す", async () => {
  const { getBriefItem } = await import("@/lib/weekly-brief");
  const body = getBriefItem(null, "jin-relation")!;
  const item = body.item as { points: { topic: string; text: string }[]; jin_latest: { as_of: string } };
  const text = item.points.map((p) => p.text).join("\n");
  expect(text).toContain("The only rice item at JIN whose price moved from the base date on October 19 was Yamagata Tsuyahime rice, 5kg, at -41%");
  expect(text).toContain("Alcoholic beverages, Non-alcoholic beverages and Fish & seafood were not observed in the series excluding promotions (30% of the weight not observed), and Alcoholic beverages and Fish & seafood were not observed in the series including promotions (20%)");
  expect(item.jin_latest.as_of).toBeTruthy();
});

it("Base・L402 の設定が無いときは、discovery・一覧・OpenAPI・poppy.json に Lightning と Base の記載が無い", async () => {
  const texts = [
    await (await (await import("@/app/.well-known/x402.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/x402.json"))).text(),
    await (await (await import("@/app/api/jin/brief/items/route")).GET(new Request("https://jin.x402jp.com/api/jin/brief/items"))).text(),
    await (await (await import("@/app/openapi.json/route")).GET(new Request("https://jin.x402jp.com/openapi.json"))).text(),
    await (await (await import("@/app/.well-known/poppy.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/poppy.json"))).text(),
  ];
  for (const t of texts) {
    expect(t).not.toMatch(/lightning|l402|price_sats|eip155|usdc on base|0x833589/i);
  }
});
