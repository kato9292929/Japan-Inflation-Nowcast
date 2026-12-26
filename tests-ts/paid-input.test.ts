import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import jin from "@/data/jin_public.json";

// 有料の series・movers：形の違う日付・データの無い範囲は 4xx で、402 も settle も出さない。
// 正しい入力で払ったときだけ 200（no-store）で、settle は 1 回。facilitator は合成応答。
const facilitator = vi.hoisted(() => ({ getSupported: vi.fn(), verify: vi.fn(), settle: vi.fn() }));
const network = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const recipient = "11111111111111111111111111111111";

vi.mock("@/lib/x402-server", async () => {
  const { x402ResourceServer } = await import("@x402/core/server");
  const { registerExactSvmScheme } = await import("@x402/svm/exact/server");
  const x402Server = new x402ResourceServer([facilitator]);
  registerExactSvmScheme(x402Server);
  return { x402Server, baseSupported: async () => false, x402MultiServer: () => x402Server };
});

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("X402_RECIPIENT", recipient);
  vi.stubEnv("PUBLIC_BASE_URL", "https://jin.x402jp.com");
  facilitator.getSupported.mockResolvedValue({
    kinds: [{ x402Version: 2, scheme: "exact", network, extra: { feePayer: recipient } }],
    extensions: [],
    signers: { [network]: [recipient] },
  });
  facilitator.verify.mockResolvedValue({ isValid: true, payer: recipient });
  facilitator.settle.mockResolvedValue({ success: true, payer: recipient, network, transaction: "synthetic-tx" });
});
afterEach(() => vi.unstubAllEnvs());

const route = (p: "series" | "movers") =>
  p === "series" ? import("@/app/api/jin/series/route") : import("@/app/api/jin/movers/route");

async function call(p: "series" | "movers", query: string, paid: boolean) {
  const mod = await route(p);
  const url = `https://jin.x402jp.com/api/jin/${p}${query}`;
  if (!paid) return mod.GET(new NextRequest(url));
  // 正しいクエリで 402 を取り、その要件で「払った」要求を作る（合成）。
  const challenge = await mod.GET(new NextRequest(`https://jin.x402jp.com/api/jin/${p}`));
  const req = JSON.parse(Buffer.from(challenge.headers.get("PAYMENT-REQUIRED")!, "base64").toString());
  const sig = Buffer.from(
    JSON.stringify({ x402Version: 2, resource: req.resource, accepted: req.accepts[0], payload: { transaction: "synthetic" } }),
  ).toString("base64");
  return mod.GET(new NextRequest(url, { headers: { "PAYMENT-SIGNATURE": sig } }));
}

const dates = jin.series.map((r) => r.date).sort();
const moverDates = Object.keys(jin.movers_by_date).filter(
  (d) => (jin.movers_by_date as Record<string, unknown[]>)[d].length > 0,
).sort();

const BAD: [p: "series" | "movers", q: string, status: number, error: string][] = [
  ["series", "?from=2026-13-01", 400, "invalid_date"],
  ["series", "?from=2026-02-30", 400, "invalid_date"],
  ["series", "?to=yesterday", 400, "invalid_date"],
  ["series", "?from=", 400, "invalid_date"],
  ["series", "?from=2026-10-01&to=2026-09-01", 400, "invalid_range"],
  ["series", "?from=2030-01-01", 404, "no_data_in_range"],
  ["series", "?to=2000-01-01", 404, "no_data_in_range"],
  ["movers", "?date=2026/10/19", 400, "invalid_date"],
  ["movers", "?date=2026-02-30", 400, "invalid_date"],
  ["movers", "?date=2030-01-01", 404, "no_movers_for_date"],
];

it.each(BAD)("%s%s は払っていなくても %i で、402 を出さない", async (p, q, status, error) => {
  const res = await call(p, q, false);
  expect(res.status).toBe(status);
  expect(res.headers.get("PAYMENT-REQUIRED")).toBeNull();
  expect((await res.json()).error).toBe(error);
  expect(facilitator.verify).not.toHaveBeenCalled();
  expect(facilitator.settle).not.toHaveBeenCalled();
});

it.each(BAD)("%s%s は支払いを付けても %i で、settle しない", async (p, q, status, error) => {
  const res = await call(p, q, true);
  expect(res.status).toBe(status);
  expect((await res.json()).error).toBe(error);
  expect(res.headers.get("PAYMENT-RESPONSE")).toBeNull();
  expect(facilitator.settle).not.toHaveBeenCalled();
});

it("データの無い範囲・日付の 404 は、あるデータの範囲と日付を返す", async () => {
  const s = await (await call("series", "?from=2030-01-01", false)).json();
  expect(s).toEqual({ error: "no_data_in_range", available_from: dates[0], available_to: dates[dates.length - 1] });
  const m = await (await call("movers", "?date=2030-01-01", false)).json();
  expect(m).toEqual({ error: "no_movers_for_date", available_dates: moverDates });
});

it("正しい入力で払えば 200・no-store・settle 1 回で、中身がある", async () => {
  let res = await call("series", `?from=${dates[0]}&to=${dates[dates.length - 1]}`, true);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect((await res.json()).series.length).toBeGreaterThan(0);
  expect(facilitator.settle).toHaveBeenCalledTimes(1);

  res = await call("movers", `?date=${moverDates[0]}`, true);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect((await res.json()).movers.length).toBeGreaterThan(0);
  expect(facilitator.settle).toHaveBeenCalledTimes(2);
});

it("CORS で X-Payment-Refetch-Proof を受け付ける", async () => {
  const res = (await route("series")).OPTIONS();
  expect(res.headers.get("access-control-allow-headers")).toContain("X-Payment-Refetch-Proof");
});

// NEAR Intents（quote で入金先を作る）と L402（402 でインボイスを作る）は、ハンドラより前に代金を受ける。
// 形の違う入力は、そのどちらにも届く前に 4xx にする（入金先もインボイスも作らない）。
describe("NEAR Intents・L402 を有効にしても、不正な入力では入金先もインボイスも作らない", () => {
  let calls: string[];
  beforeEach(() => {
    calls = [];
    vi.stubEnv("NEAR_INTENTS_FACILITATOR_URL", "https://fac.test/");
    vi.stubEnv("PHOENIXD_URL", "https://phoenixd.test");
    vi.stubEnv("PHOENIXD_PASSWORD", "limited-pw");
    vi.stubEnv("L402_MACAROON_SECRET", "paid-input-secret-paid-input-secret-0123");
    vi.stubEnv("L402_REPLAY_STORE", "memory");
    vi.stubEnv("L402_PRICE_SATS_SERIES", "20");
    vi.stubEnv("L402_PRICE_SATS_MOVERS", "40");
    vi.stubGlobal("fetch", vi.fn(async (u: string | URL) => {
      calls.push(String(u));
      if (String(u) === "https://fac.test/supported") {
        return Response.json({ kinds: [{ x402Version: 2, scheme: "exact", network: "eip155:42161", extra: { "near-intents": {} } }] });
      }
      if (String(u).startsWith("https://phoenixd.test")) {
        return Response.json({ amountSat: 20, paymentHash: "ab".repeat(32), serialized: "lnbc200n1synthetic" });
      }
      return Response.json({ success: false, errorReason: "requirements_unresolved", extra: { depositAddress: "0xdeposit" } });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  const quote = (p: "series" | "movers") =>
    Buffer.from(JSON.stringify({
      x402Version: 2,
      resource: { url: `https://jin.x402jp.com/api/jin/${p}` },
      accepted: { scheme: "exact", network: "eip155:42161", payTo: "x402:unresolved", extra: { assetDeliveryMethod: "near-intents", paymentFlow: "upfront" } },
      payload: { type: "quote", refundTo: "0x2527D02599Ba641c19Fea793Cd0f9A6e8457c317" },
    })).toString("base64");

  it("正しい入力なら、402 に NEAR Intents の項目と L402 のインボイスが載る（前提の確認）", async () => {
    const res = await (await route("series")).GET(new NextRequest("https://jin.x402jp.com/api/jin/series"));
    expect(res.status).toBe(402);
    expect(res.headers.get("www-authenticate")).toMatch(/^L402 macaroon="[^"]+", invoice="lnbc/);
    const pr = JSON.parse(Buffer.from(res.headers.get("PAYMENT-REQUIRED")!, "base64").toString());
    expect(pr.accepts.map((a: { network: string }) => a.network)).toContain("eip155:42161");
    expect(calls.some((u) => u.startsWith("https://phoenixd.test"))).toBe(true);
  });

  it.each(BAD)("%s%s：未払いでも NEAR Intents の quote でも %i で、facilitator にも phoenixd にも問い合わせない", async (p, q, status) => {
    const mod = await route(p);
    const url = `https://jin.x402jp.com/api/jin/${p}${q}`;
    for (const headers of [{}, { "PAYMENT-SIGNATURE": quote(p) }]) {
      const res = await mod.GET(new NextRequest(url, { headers }));
      expect(res.status).toBe(status);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(res.headers.get("PAYMENT-REQUIRED")).toBeNull();
      expect(res.headers.get("PAYMENT-RESPONSE")).toBeNull();
    }
    expect(calls).toEqual([]);
  });
});
