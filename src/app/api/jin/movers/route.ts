// GET /api/jin/movers — $0.02。x402（Solana USDC・Base USDC）と L402（Lightning）。指定日（既定は最新日）の mover SKU。
// promo_tag は観測事実のみ。確率・予測は含めない。
import { getJinMovers } from "@/lib/jin-data";
import { JIN_MOVERS_PRICE } from "@/lib/jin-prices";
import { checkMoversQuery } from "@/lib/jin-query";
import { withPoppyLog } from "@/lib/poppy";
import { corsPreflight, withPaywall } from "@/lib/x402-route";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Poppy-Session は検証せずに受け付ける（Session の情報を使わない）。ログを出すだけで、決済の処理は変えない。
const paid = withPaywall(
  (req: NextRequest) => {
    const date = new URL(req.url).searchParams.get("date");
    return NextResponse.json(getJinMovers(date));
  },
  {
    price: JIN_MOVERS_PRICE,
    description:
      "JIN daily inflation nowcast movers: per-day mover SKUs vs base date, with promo tags. " +
      "Single-store observation, not a forecast.",
    resourcePath: "/api/jin/movers",
    base: true,
    l402: {
      priceKey: "L402_PRICE_SATS_MOVERS",
      scope: () => ({ path: "/api/jin/movers" }),
      invoiceDescription: () => "JIN movers",
    },
  },
);

// 形の違う日付・データの無い範囲は 402 を出す前に 4xx（支払いをさせない。払った後の再送でも settle しない）。
export const GET = withPoppyLog("/api/jin/movers", async (req: NextRequest) =>
  checkMoversQuery(new URL(req.url).searchParams) ?? paid(req),
);

export const OPTIONS = () => corsPreflight();
