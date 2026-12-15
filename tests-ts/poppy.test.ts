import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Poppy の入口（poppy.json・openapi.json）と、Poppy-Session 付きでも API が今までどおり動くこと。
// facilitator は合成応答に置き換え、実決済は行わない。
const facilitator = vi.hoisted(() => ({
  getSupported: vi.fn(), verify: vi.fn(), settle: vi.fn(),
}));
const network = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const feePayer = "CjNFTjvBhbJJd2B5ePPMHRLx1ELZpa8dwQgGL727eKww";

vi.mock("@/lib/x402-server", async () => {
  const { x402ResourceServer } = await import("@x402/core/server");
  const { registerExactSvmScheme } = await import("@x402/svm/exact/server");
  const x402Server = new x402ResourceServer([facilitator]);
  registerExactSvmScheme(x402Server);
  return { x402Server };
});

const b64url = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const SECRET_SIG = "c2lnbmF0dXJlLXNob3VsZC1uZXZlci1iZS1sb2dnZWQ";
const SESSION = [
  b64url({ alg: "EdDSA", typ: "poppy-session+jwt", kid: "key-1" }),
  b64url({ iss: "https://agent.example", sub: "user-123", aud: "jin.x402jp.com", exp: 9999999999 }),
  SECRET_SIG,
].join(".");

let logs: string[] = [];
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("PUBLIC_BASE_URL", "https://jin.x402jp.com");
  delete process.env.X402_RECIPIENT;
  facilitator.getSupported.mockResolvedValue({
    kinds: [{ x402Version: 2, scheme: "exact", network, extra: { feePayer } }],
    extensions: [], signers: { [network]: [feePayer] },
  });
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const poppyLogs = () =>
  logs.flatMap((line) => {
    try {
      const v = JSON.parse(line);
      return v?.event === "poppy_request" ? [v] : [];
    } catch {
      return [];
    }
  });

it("poppy.json は 1.0・公開ドメイン・auth なしで、OpenAPI を指し、Host を偽っても名乗りは変わらない", async () => {
  const route = await import("@/app/.well-known/poppy.json/route");
  const res = await route.GET(new Request("https://evil.example/.well-known/poppy.json"));
  expect(res.status).toBe(200);
  const doc = await res.json();
  expect(doc.protocol_version).toBe("1.0");
  expect(doc.organization.domain).toBe("jin.x402jp.com");
  expect(doc.auth).toBeUndefined();
  expect(doc.apis).toHaveLength(1);
  expect(doc.apis[0]).toMatchObject({ type: "openapi", url: "https://jin.x402jp.com/openapi.json" });
  expect(doc.apis[0].description).toMatch(/402/);
  expect(doc.apis[0].description).toMatch(/\$0\.01/);
  expect(doc.apis[0].description).toMatch(/\$0\.02/);
  expect(doc.apis[0].description).toMatch(/Solana/);
  expect(doc.apis[0].description).toMatch(/not the official CPI/);
  expect(poppyLogs()).toHaveLength(1);
});

it("OpenAPI の価格・ネットワーク・資産・payTo は 402 の設定と同じ", async () => {
  const { PAY_TO, SOLANA_NETWORK, USDC_ASSET } = await import("@/lib/x402-config");
  const route = await import("@/app/openapi.json/route");
  const doc = await (await route.GET(new Request("https://jin.x402jp.com/openapi.json"))).json();
  expect(doc.openapi).toBe("3.1.0");
  expect(doc.servers).toEqual([{ url: "https://jin.x402jp.com" }]);
  expect(doc.paths["/api/jin/latest"].get["x-x402"]).toBeUndefined();
  expect(doc.paths["/api/jin/series"].get["x-x402"]).toEqual({
    price: "$0.01", network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO,
    accepts: [{ network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO }],
  });
  expect(doc.paths["/api/jin/movers"].get["x-x402"]).toEqual({
    price: "$0.02", network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO,
    accepts: [{ network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO }],
  });
  expect(PAY_TO).toBe("4s8XQC2WzRfgH8Xiep7ybnCW11VKRCMwxQF6jknx3VPf");
});

it("Session JWT は検証せずに iss・typ・kid だけを読み、トークン・署名・sub は残さない", async () => {
  const { summarizePoppySession, poppyRequestRecord } = await import("@/lib/poppy");
  expect(summarizePoppySession(null)).toBeNull();
  expect(summarizePoppySession(SESSION)).toEqual({
    iss: "https://agent.example", typ: "poppy-session+jwt", kid: "key-1",
  });
  expect(summarizePoppySession("not-a-jwt")).toEqual({ iss: null, typ: null, kid: null });
  expect(summarizePoppySession("a.b.c")).toEqual({ iss: null, typ: null, kid: null });

  const req = new Request("https://jin.x402jp.com/api/jin/latest", {
    headers: { "poppy-session": SESSION, "poppy-version": "1.0", "user-agent": "Muse/1.0" },
  });
  const record = poppyRequestRecord(req, "/api/jin/latest", new Date("2026-12-05T00:00:00Z"));
  expect(record).toEqual({
    event: "poppy_request", route: "/api/jin/latest", method: "GET", at: "2026-12-05T00:00:00.000Z",
    user_agent: "Muse/1.0", poppy_session: true, poppy_version: "1.0",
    session: { iss: "https://agent.example", typ: "poppy-session+jwt", kid: "key-1" },
  });
  const line = JSON.stringify(record);
  expect(line).not.toContain(SECRET_SIG);
  expect(line).not.toContain("user-123");
  expect(line).not.toContain(SESSION.split(".")[1]);
});

it("Poppy-Session 付きでも latest は 200、series・movers は同じ 402 を返し、それぞれ 1 行ログが出る", async () => {
  const headers = { "poppy-session": SESSION, "poppy-version": "1.0", "user-agent": "Muse/1.0" };
  const latest = await import("@/app/api/jin/latest/route");
  const series = await import("@/app/api/jin/series/route");
  const movers = await import("@/app/api/jin/movers/route");

  expect((await latest.GET(new Request("https://jin.x402jp.com/api/jin/latest", { headers }))).status).toBe(200);

  const requirements = async (path: string, mod: { GET: (r: NextRequest) => Promise<Response> }, h?: HeadersInit) => {
    const res = await mod.GET(new NextRequest(`https://jin.x402jp.com${path}`, { headers: h }));
    expect(res.status).toBe(402);
    return JSON.parse(Buffer.from(res.headers.get("PAYMENT-REQUIRED")!, "base64").toString());
  };
  for (const [path, mod, amount] of [
    ["/api/jin/series", series, "10000"],
    ["/api/jin/movers", movers, "20000"],
  ] as const) {
    const withSession = await requirements(path, mod, headers);
    const without = await requirements(path, mod);
    expect(withSession.accepts).toEqual(without.accepts);
    expect(withSession.accepts[0]).toMatchObject({
      network, payTo: "4s8XQC2WzRfgH8Xiep7ybnCW11VKRCMwxQF6jknx3VPf", amount,
    });
  }
  expect(facilitator.verify).not.toHaveBeenCalled();
  expect(facilitator.settle).not.toHaveBeenCalled();

  const records = poppyLogs();
  expect(records.map((r) => [r.route, r.poppy_session])).toEqual([
    ["/api/jin/latest", true],
    ["/api/jin/series", true],
    ["/api/jin/series", false],
    ["/api/jin/movers", true],
    ["/api/jin/movers", false],
  ]);
  for (const line of logs) expect(line).not.toContain(SECRET_SIG);
});

it("brief は $0.05 の 402 を返し、OpenAPI・discovery・poppy.json に同じ価格で載る", async () => {
  const brief = await import("@/app/api/jin/brief/route");
  const res = await brief.GET(new NextRequest("https://jin.x402jp.com/api/jin/brief", { headers: { "poppy-session": SESSION } }));
  expect(res.status).toBe(402);
  const req = JSON.parse(Buffer.from(res.headers.get("PAYMENT-REQUIRED")!, "base64").toString());
  expect(req.accepts[0]).toMatchObject({ network, payTo: "4s8XQC2WzRfgH8Xiep7ybnCW11VKRCMwxQF6jknx3VPf", amount: "50000" });
  expect(facilitator.settle).not.toHaveBeenCalled();

  const openapi = await (await (await import("@/app/openapi.json/route")).GET(new Request("https://jin.x402jp.com/openapi.json"))).json();
  expect(openapi.paths["/api/jin/brief"].get["x-x402"].price).toBe("$0.05");
  const discovery = await (await (await import("@/app/.well-known/x402.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/x402.json"))).json();
  expect(discovery.endpoints).toContainEqual(
    expect.objectContaining({ resource: "https://jin.x402jp.com/api/jin/brief", price: "$0.05", free: false }),
  );
  const poppy = await (await (await import("@/app/.well-known/poppy.json/route")).GET(new Request("https://jin.x402jp.com/.well-known/poppy.json"))).json();
  expect(poppy.apis[0].description).toMatch(/\/api\/jin\/brief/);
  expect(poppyLogs().some((r) => r.route === "/api/jin/brief" && r.poppy_session)).toBe(true);
});

it("brief の中身：最新週が既定、数字ごとに出典と照合の有無、jin-relation に JIN の最新値。無い週は null", async () => {
  const { getWeeklyBrief } = await import("@/lib/weekly-brief");
  const body = getWeeklyBrief(null);
  if (!body) throw new Error("brief missing");
  expect(body.week_of).toBe(body.available_weeks[body.available_weeks.length - 1]);
  for (const [id, item] of Object.entries(body.items) as [string, { figures?: Record<string, unknown>[] }][]) {
    for (const f of item.figures ?? []) {
      expect(f.source_url, id).toMatch(/^https:\/\//);
      expect(["primary_checked", "press_only"]).toContain(f.verification);
    }
  }
  expect((body.items["jin-relation"] as { jin_latest: { as_of: string } }).jin_latest.as_of).toBeTruthy();
  expect(getWeeklyBrief("1999-01-01")).toBeNull();
});
