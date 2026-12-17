// /mcp — JIN の MCP サーバ（Streamable HTTP・セッションなし・JSON 応答）。無料・読み取り専用。
// サーバレスでインスタンス間の状態を持たないよう、リクエストごとにサーバと transport を作る。
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpServer } from "@/lib/mcp-server";
import { checkMcpRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "access-control-expose-headers": "Mcp-Session-Id, Mcp-Protocol-Version",
};

/** 本文の上限（JSON-RPC 1 件には十分な大きさ）。超えたら transport に渡さず 413。 */
const MAX_BODY_BYTES = 64 * 1024;

const rpcError = (status: number, code: number, message: string, extra: Record<string, string> = {}) =>
  Response.json(
    { jsonrpc: "2.0", error: { code, message }, id: null },
    { status, headers: { ...CORS, "cache-control": "no-store", ...extra } },
  );

/** 上限まで読む。超えたら null。content-length が無い（chunked）ときも途中で止める。 */
async function readCapped(req: Request): Promise<string | null> {
  const len = Number(req.headers.get("content-length"));
  if (Number.isFinite(len) && len > MAX_BODY_BYTES) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** transport に渡す前の門：IP ごとの回数 → 本文の大きさ → 一括（配列）の拒否。 */
async function gate(req: Request): Promise<Response | Request> {
  const rate = await checkMcpRateLimit(req);
  if (!rate.ok) {
    return rpcError(429, -32000, "Too many requests.", {
      "retry-after": String(rate.retryAfter),
      "ratelimit-limit": String(rate.limit),
    });
  }
  const text = await readCapped(req);
  if (text === null) return rpcError(413, -32600, `Request body too large (max ${MAX_BODY_BYTES} bytes).`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined; // 壊れた JSON は transport が Parse error を返す
  }
  if (Array.isArray(parsed)) return rpcError(400, -32600, "Batch requests are not supported.");
  return new Request(req.url, { method: req.method, headers: req.headers, body: text });
}

async function handle(incoming: Request): Promise<Response> {
  const gated = await gate(incoming);
  if (gated instanceof Response) return gated;
  const req = gated;
  const server = buildMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
    headers.set("cache-control", "no-store");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  } finally {
    await server.close();
  }
}

// セッションもサーバ発のストリームも持たないので、GET（SSE）と DELETE（セッション終了）は 405 にする（MCP 仕様）。
const notAllowed = () =>
  Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed. Use POST." }, id: null },
    { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } },
  );

export const POST = handle;
export const GET = notAllowed;
export const DELETE = notAllowed;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
