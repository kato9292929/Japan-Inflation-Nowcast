import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import jin from "@/data/jin_public.json";

// API の配信は英語だけ。全エンドポイントの応答（有料は払った状態）と公開情報に、
// 日本語の文字（ひらがな・カタカナ・漢字・全角記号）が入っていないことを確かめる。
// 有料の応答は L402 の再送（テスト用の偽 phoenixd と使い回し防止の記録）で 200 まで通す。
// 本番は L402 を止めているが、払ったあとに返る本文は x402 と同じハンドラが作る。
const JAPANESE = /[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;

function noJapanese(label: string, text: string) {
  const m = JAPANESE.exec(text);
  expect(m, `${label}: "${m ? text.slice(Math.max(0, m.index - 30), m.index + 30) : ""}"`).toBeNull();
}

const facilitator = vi.hoisted(() => ({ getSupported: vi.fn(), verify: vi.fn(), settle: vi.fn() }));
vi.mock("@/lib/x402-server", async () => {
  const { x402ResourceServer } = await import("@x402/core/server");
  const { registerExactSvmScheme } = await import("@x402/svm/exact/server");
  const x402Server = new x402ResourceServer([facilitator]);
  registerExactSvmScheme(x402Server);
  return { x402Server, x402MultiServer: () => x402Server, baseSupported: async () => false };
});

const solanaNet = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
let preimages: string[] = [];

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv("PUBLIC_BASE_URL", "https://jin.x402jp.com");
  facilitator.getSupported.mockResolvedValue({
    kinds: [{ x402Version: 2, scheme: "exact", network: solanaNet, extra: { feePayer: "CjNFTjvBhbJJd2B5ePPMHRLx1ELZpa8dwQgGL727eKww" } }],
    extensions: [],
    signers: {},
  });
  preimages = [];
  vi.stubGlobal("fetch", vi.fn(async () => {
    const preimage = randomBytes(32).toString("hex");
    preimages.push(preimage);
    const paymentHash = createHash("sha256").update(Buffer.from(preimage, "hex")).digest("hex");
    return new Response(JSON.stringify({ amountSat: 20, paymentHash, serialized: `lnbc1u1test${preimages.length}` }));
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function enablePaidTestPath() {
  vi.stubEnv("PHOENIXD_URL", "https://phoenixd.test");
  vi.stubEnv("PHOENIXD_PASSWORD", "pw");
  vi.stubEnv("L402_MACAROON_SECRET", "english-test-secret-english-test-secret");
  vi.stubEnv("L402_REPLAY_STORE", "memory");
  for (const k of ["SERIES", "MOVERS", "BRIEF", "BRIEF_ITEM"]) vi.stubEnv(`L402_PRICE_SATS_${k}`, "20");
}

type Get = (req: NextRequest) => Promise<Response>;

/** 402 を受け取り、その請求書の preimage で払い直した 200 の本文を返す。402 のヘッダの中身も確かめる。 */
async function paid(label: string, url: string, get: Get): Promise<string> {
  const first = await get(new NextRequest(url));
  expect(first.status, label).toBe(402);
  noJapanese(`${label} PAYMENT-REQUIRED`, Buffer.from(first.headers.get("PAYMENT-REQUIRED")!, "base64").toString());
  noJapanese(`${label} 402 body`, await first.text());
  const mac = /macaroon="([^"]+)"/.exec(first.headers.get("www-authenticate") ?? "")![1];
  const second = await get(
    new NextRequest(url, { headers: { authorization: `L402 ${mac}:${preimages[preimages.length - 1]}` } }),
  );
  expect(second.status, label).toBe(200);
  return second.text();
}

it("JIN の品名・分類名には全部英語名がある（観測日を足すときに英語名も足す）", async () => {
  const { hasCategoryEn, hasItemEn } = await import("@/lib/en");
  const movers = Object.values(jin.movers_by_date as Record<string, { category: string; item: string }[]>).flat();
  const cats = new Set(movers.map((m) => m.category));
  for (const r of jin.series as { imputed_categories_excl?: string[]; imputed_categories_incl?: string[] }[]) {
    for (const c of [...(r.imputed_categories_excl ?? []), ...(r.imputed_categories_incl ?? [])]) cats.add(c);
  }
  for (const c of cats) expect(hasCategoryEn(c), c).toBe(true);
  for (const m of movers) expect(hasItemEn(m.item), m.item).toBe(true);
});

it("有料のエンドポイントは、払った状態の応答に日本語が無い", async () => {
  enablePaidTestPath();
  const series = (await import("@/app/api/jin/series/route")).GET as Get;
  const movers = (await import("@/app/api/jin/movers/route")).GET as Get;
  const brief = (await import("@/app/api/jin/brief/route")).GET as Get;
  const item = (await import("@/app/api/jin/brief/[item]/route")).GET;
  const { BRIEF_ITEM_IDS } = await import("@/lib/weekly-brief");

  noJapanese("series", await paid("series", "https://jin.x402jp.com/api/jin/series", series));
  for (const date of Object.keys(jin.movers_by_date)) {
    const body = await paid(`movers ${date}`, `https://jin.x402jp.com/api/jin/movers?date=${date}`, movers);
    noJapanese(`movers ${date}`, body);
    expect(JSON.parse(body).movers.length).toBeGreaterThan(0);
  }
  noJapanese("brief", await paid("brief", "https://jin.x402jp.com/api/jin/brief", brief));
  for (const id of BRIEF_ITEM_IDS) {
    const get: Get = (req) => item(req, { params: Promise.resolve({ item: id }) });
    const body = await paid(`brief/${id}`, `https://jin.x402jp.com/api/jin/brief/${id}`, get);
    noJapanese(`brief/${id}`, body);
    expect(JSON.parse(body).item_id).toBe(id);
  }
});

it("無料のエンドポイント・404・公開情報に日本語が無い", async () => {
  const texts: [string, Response | Promise<Response>][] = [
    ["latest", (await import("@/app/api/jin/latest/route")).GET(new Request("https://jin.x402jp.com/api/jin/latest"))],
    ["brief/items", (await import("@/app/api/jin/brief/items/route")).GET(new Request("https://jin.x402jp.com/api/jin/brief/items"))],
    ["inflation/latest", (await import("@/app/api/inflation/latest/route")).GET()],
    ["x402.json", (await import("@/app/.well-known/x402.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/x402.json"))],
    ["openapi.json", (await import("@/app/openapi.json/route")).GET(new Request("https://jin.x402jp.com/openapi.json"))],
    ["poppy.json", (await import("@/app/.well-known/poppy.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/poppy.json"))],
  ];
  const inflation = (await import("@/app/api/inflation/[country]/route")).GET;
  for (const c of ["jp", "kr", "sg"]) {
    texts.push([`inflation/${c}`, inflation(new NextRequest(`https://jin.x402jp.com/api/inflation/${c}`), { params: Promise.resolve({ country: c }) })]);
  }
  const item = (await import("@/app/api/jin/brief/[item]/route")).GET;
  texts.push(["brief/nope", item(new NextRequest("https://jin.x402jp.com/api/jin/brief/nope"), { params: Promise.resolve({ item: "nope" }) })]);
  for (const [label, res] of texts) {
    const r = await res;
    expect(r.status, label).toBeLessThan(500);
    noJapanese(label, await r.text());
  }
});

it("MCP のツール一覧と全ツールの応答に日本語が無い", async () => {
  const { POST } = await import("@/app/mcp/route");
  const rpc = async (method: string, params: Record<string, unknown> = {}) => {
    const res = await POST(
      new Request("https://jin.x402jp.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
    return res.text();
  };
  noJapanese("mcp initialize", await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } }));
  const list = await rpc("tools/list");
  noJapanese("mcp tools/list", list);
  const tools = (JSON.parse(list).result.tools as { name: string }[]).map((t) => t.name);
  expect(tools.length).toBeGreaterThan(0);
  const args: Record<string, Record<string, unknown>[]> = {
    get_official_cpi: [{ country: "jp" }, { country: "kr" }, { country: "sg" }],
    get_item_moves: Object.keys(jin.movers_by_date).map((date) => ({ date })).concat([{ date: "2026-07-01" }]),
  };
  for (const name of tools) {
    for (const a of args[name] ?? [{}]) noJapanese(`mcp ${name} ${JSON.stringify(a)}`, await rpc("tools/call", { name, arguments: a }));
  }
});

it("トップページの API 一覧に日本語が無い", () => {
  const src = readFileSync("src/app/Wire.tsx", "utf8");
  const start = src.indexOf('<article id="api"');
  const section = src.slice(start, src.indexOf("</article>", start));
  expect(start).toBeGreaterThan(0);
  noJapanese("top page API list", section.replace(/\{\/\*[\s\S]*?\*\/\}/g, ""));
});
