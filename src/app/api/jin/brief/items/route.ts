// GET /api/jin/brief/items — 無料。その週の項目一覧（ID・タイトル・公表日・URL・価格・払える方法）。
// ?week=YYYY-MM-DD で過去の週。無い週は 404。
import { briefPath, itemPath, notFound } from "@/lib/brief-routes";
import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE, l402PriceSats } from "@/lib/jin-prices";
import { withPoppyLog } from "@/lib/poppy";
import { listBriefItems } from "@/lib/weekly-brief";
import { PUBLIC_BASE_URL } from "@/lib/x402-config";
import { corsHeaders, corsPreflight, paymentMethods } from "@/lib/x402-route";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withPoppyLog("/api/jin/brief/items", (req: Request) => {
  const week = new URL(req.url).searchParams.get("week");
  const list = listBriefItems(week);
  if (!list) return notFound("week_not_found");
  const q = week ? `?week=${list.week_of}` : "";
  return NextResponse.json(
    {
      ...list,
      all_items: {
        url: `${PUBLIC_BASE_URL}${briefPath}${q}`,
        price: JIN_BRIEF_PRICE,
        price_sats: l402PriceSats("L402_PRICE_SATS_BRIEF"),
        payment_methods: paymentMethods({ base: true, l402PriceKey: "L402_PRICE_SATS_BRIEF" }),
      },
      items: list.items.map((i) => ({
        ...i,
        url: `${PUBLIC_BASE_URL}${itemPath(i.id)}${q}`,
        price: JIN_BRIEF_ITEM_PRICE,
        price_sats: l402PriceSats("L402_PRICE_SATS_BRIEF_ITEM"),
      })),
      item_payment_methods: paymentMethods({ base: true, l402PriceKey: "L402_PRICE_SATS_BRIEF_ITEM" }),
    },
    { headers: corsHeaders() },
  );
});

export const OPTIONS = () => corsPreflight();
