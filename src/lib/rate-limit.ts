// /mcp（無料）の IP ごとの回数制限。固定窓（MCP_RATE_LIMIT 回 / MCP_RATE_WINDOW_SEC 秒）。
// 数えるのは売り手ログと同じ Upstash Redis（SALES_LOG_KV_REST_URL / _TOKEN、キーは rl:mcp:*）。
// IP はそのまま保存しない（sha256 の先頭だけをキーにし、窓が過ぎたら消える）。
// 保存先が無い・応答しないときは制限しない（無料の MCP を道連れにしない）。テストは RATE_LIMIT_STORE=memory。
import { createHash } from "node:crypto";

const KV_TIMEOUT_MS = 1500;
export const DEFAULT_LIMIT = 60;
export const DEFAULT_WINDOW_SEC = 60;

const memory = new Map<string, number>();
export function resetMemoryRateLimit() {
  memory.clear();
}

function config() {
  const limit = Number(process.env.MCP_RATE_LIMIT) || DEFAULT_LIMIT;
  const windowSec = Number(process.env.MCP_RATE_WINDOW_SEC) || DEFAULT_WINDOW_SEC;
  return { limit, windowSec };
}

/** Vercel は x-forwarded-for / x-real-ip を上書きする（外から送られた値は通さない）。 */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || "unknown";
}

async function incr(key: string, windowSec: number): Promise<number | null> {
  if (process.env.RATE_LIMIT_STORE === "memory") {
    const n = (memory.get(key) ?? 0) + 1;
    memory.set(key, n);
    return n;
  }
  const url = process.env.SALES_LOG_KV_REST_URL?.replace(/\/$/, "");
  const token = process.env.SALES_LOG_KV_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify([["INCR", key], ["EXPIRE", key, windowSec * 2]]),
      signal: AbortSignal.timeout(KV_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const [r] = (await res.json()) as { result: unknown }[];
    return typeof r?.result === "number" ? r.result : null;
  } catch (e) {
    console.warn("[rate-limit] 数えられないため制限しない", e);
    return null;
  }
}

export type RateResult = { ok: true } | { ok: false; retryAfter: number; limit: number };

export async function checkMcpRateLimit(req: Request, now = Date.now()): Promise<RateResult> {
  const { limit, windowSec } = config();
  const windowStart = Math.floor(now / 1000 / windowSec);
  const ipHash = createHash("sha256").update(clientIp(req)).digest("hex").slice(0, 16);
  const n = await incr(`rl:mcp:${ipHash}:${windowStart}`, windowSec);
  if (n === null || n <= limit) return { ok: true };
  const retryAfter = Math.max(1, (windowStart + 1) * windowSec - Math.floor(now / 1000));
  return { ok: false, retryAfter, limit };
}
