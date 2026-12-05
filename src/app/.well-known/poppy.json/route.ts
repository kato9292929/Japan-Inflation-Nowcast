// GET /.well-known/poppy.json — Personal Agent Protocol（Poppy）1.0 の入口。
// 静的ファイルではなく関数で返し、リクエストごとにログを出す（日時・User-Agent・Poppy-Session の有無と
// iss/typ/kid・Poppy-Version。トークン全体は残さない）。リダイレクトはしない（仕様 3章）。
// サインインは無いので auth は置かない（issuer の無い Company）。apis には OpenAPI の定義だけを載せる。
// MCP（/mcp）は series を無料で返すので載せない（有料の API を x402 で使う経路をはっきりさせるため）。
import { logPoppyRequest, poppyDocument } from "@/lib/poppy";
import { PUBLIC_BASE_URL } from "@/lib/x402-config";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  logPoppyRequest(req, "/.well-known/poppy.json");
  // organization.domain は公開の URL（402 の resource と同じ設定）のホスト。リクエストの Host からは作らない
  // （プロキシの後ろで内部のホストが入るのと、Host を偽ったリクエストで別のドメインを名乗るのを避ける）。
  const host = new URL(PUBLIC_BASE_URL).host.toLowerCase();
  return NextResponse.json(poppyDocument(host), {
    headers: {
      "cache-control": "public, max-age=300",
      "access-control-allow-origin": "*",
    },
  });
}
