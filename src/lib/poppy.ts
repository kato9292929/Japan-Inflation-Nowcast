// Personal Agent Protocol（Poppy）1.0 の入口まわり。
// JIN は Session の情報を使わない（サインインも Session ごとの状態もない）ので、Poppy-Session ヘッダーは
// 検証せずに受け付け、どの API も今までどおり動く（仕様 7章・5.3：Session claims を使わない API は無視してよい）。
// ここでは観測のためにリクエストごとに 1 行だけログを出す。トークン全体・署名・本文は残さず、
// Session JWT は検証せずに読んで iss（ペイロード）と typ・kid（ヘッダー）だけを出す。

import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE, JIN_MOVERS_PRICE, JIN_SERIES_PRICE, l402PriceSats } from "./jin-prices";
import { l402Configured } from "./l402";
import { basePayTo } from "./x402-config";

// 載せるのは今の設定で出せる払い方だけ。
const payNetworks = () => (basePayTo() ? "Solana or Base" : "Solana");
const lightningListed = () => l402Configured() && !!l402PriceSats("L402_PRICE_SATS_BRIEF_ITEM");

export const POPPY_VERSION = "1.0";

export type PoppySessionSummary = { iss: string | null; typ: string | null; kid: string | null } | null;

const MAX_FIELD = 200;
const MAX_TOKEN = 16_384;

function clip(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  return value.length > MAX_FIELD ? `${value.slice(0, MAX_FIELD)}…` : value;
}

function decodePart(part: string): Record<string, unknown> | null {
  try {
    const json = Buffer.from(part, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Poppy-Session の JWT を検証せずに読み、iss・typ・kid だけを返す（読めなければ全部 null）。 */
export function summarizePoppySession(token: string | null): PoppySessionSummary {
  if (!token) return null;
  const parts = token.trim().split(".");
  if (token.length > MAX_TOKEN || parts.length !== 3) return { iss: null, typ: null, kid: null };
  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  return { iss: clip(payload?.iss), typ: clip(header?.typ), kid: clip(header?.kid) };
}

/** 1 リクエストぶんの記録（ログに出す形）。 */
export function poppyRequestRecord(req: Request, route: string, now = new Date()) {
  const session = req.headers.get("poppy-session");
  return {
    event: "poppy_request",
    route,
    method: req.method,
    at: now.toISOString(),
    user_agent: clip(req.headers.get("user-agent")),
    poppy_session: session !== null,
    poppy_version: clip(req.headers.get("poppy-version")),
    session: summarizePoppySession(session),
  };
}

/** Vercel のログ（関数の stdout）に 1 行の JSON を出す。失敗しても応答には影響させない。 */
export function logPoppyRequest(req: Request, route: string) {
  try {
    console.log(JSON.stringify(poppyRequestRecord(req, route)));
  } catch {
    // ログの失敗で API を止めない
  }
}

/** ハンドラの前でログを出すだけのラッパ（応答・決済の処理には触れない）。 */
export function withPoppyLog<Q extends Request, A extends unknown[], R>(
  route: string,
  handler: (req: Q, ...rest: A) => R,
) {
  return (req: Q, ...rest: A): R => {
    logPoppyRequest(req, route);
    return handler(req, ...rest);
  };
}

/** poppy.json の中身。organization.domain は配信元のホスト（仕様 3.1）。auth は置かない（サインインなし）。 */
export function poppyDocument(host: string) {
  return {
    protocol_version: POPPY_VERSION,
    organization: { name: "Japan Inflation Nowcall (JIN)", domain: host },
    apis: [
      {
        type: "openapi",
        url: `https://${host}/openapi.json`,
        description:
          "Japan food price nowcast for Tokyo (a store-front observation index, not the official CPI). " +
          "GET /api/jin/latest and GET /api/jin/brief/items (the weekly brief's item list) are free. " +
          `GET /api/jin/brief/{item} (one item of the weekly food-inflation brief, figures checked against primary sources, ${JIN_BRIEF_ITEM_PRICE}), ` +
          `GET /api/jin/brief (all items, ${JIN_BRIEF_PRICE}), GET /api/jin/series (full daily history, ${JIN_SERIES_PRICE}) ` +
          `and GET /api/jin/movers (item-level moves, ${JIN_MOVERS_PRICE}) answer HTTP 402 ` +
          `and require an x402 payment in USDC on ${payNetworks()}; retry with the PAYMENT-SIGNATURE header.` +
          (lightningListed() ? " The same 402 also offers Lightning (L402) in WWW-Authenticate." : ""),
      },
    ],
  };
}
