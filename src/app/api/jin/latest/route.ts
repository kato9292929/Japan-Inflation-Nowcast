// GET /api/jin/latest — 無料・CORS open。最新観測日の指数（観測値のみ）＋ passthrough_gap。
import { getJinLatest } from "@/lib/jin-data";
import { withPoppyLog } from "@/lib/poppy";
import { corsHeaders, corsPreflight } from "@/lib/x402-route";
import { NextResponse } from "next/server";

// リクエストごとに Poppy のログを出すため、静的配信ではなく関数で返す（中身は同じ）。
export const dynamic = "force-dynamic";

export const GET = withPoppyLog("/api/jin/latest", (_req: Request) =>
  NextResponse.json(getJinLatest(), { headers: corsHeaders() }),
);
export const OPTIONS = () => corsPreflight();
