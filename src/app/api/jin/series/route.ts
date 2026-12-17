// GET /api/jin/series — $0.01。x402（Solana USDC・Base USDC）と L402（Lightning）。指数時系列（from/to クエリ）。
import { getJinSeries } from "@/lib/jin-data";
import { JIN_SERIES_PRICE } from "@/lib/jin-prices";
import { checkSeriesQuery } from "@/lib/jin-query";
import { withPoppyLog } from "@/lib/poppy";
import { corsPreflight, withPaywall } from "@/lib/x402-route";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// NEAR Intents の /settle は配達を待つので長めに取る（src/lib/near-intents.ts）。
export const maxDuration = 60;

// Poppy-Session は検証せずに受け付ける（Session の情報を使わない）。ログを出すだけで、決済の処理は変えない。
const paid = withPaywall(
  (req: NextRequest) => {
    const q = new URL(req.url).searchParams;
    return NextResponse.json(getJinSeries(q.get("from"), q.get("to")));
  },
  {
    price: JIN_SERIES_PRICE,
    description:
      "JIN daily food index series (excl/incl, matched SKU count). " +
      "Single-store observation, not official CPI, not a forecast.",
    resourcePath: "/api/jin/series",
    base: true,
    nearIntents: true,
    l402: {
      priceKey: "L402_PRICE_SATS_SERIES",
      scope: () => ({ path: "/api/jin/series" }),
      invoiceDescription: () => "JIN series",
    },
  },
);

// 形の違う日付・データの無い範囲は 402 を出す前に 4xx（支払いをさせない。払った後の再送でも settle しない）。
export const GET = withPoppyLog("/api/jin/series", async (req: NextRequest) =>
  checkSeriesQuery(new URL(req.url).searchParams) ?? paid(req),
);

export const OPTIONS = () => corsPreflight();
