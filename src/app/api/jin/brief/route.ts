// GET /api/jin/brief — $0.05・Solana paywall（native withX402）。食品インフレの週次の整理。
// 一次資料で照合した数字（verification: primary_checked）と報道の数字（press_only）を分けて返し、
// JIN の店頭観測との関係と、今後の公表予定を付ける。?week=YYYY-MM-DD で過去の週。予測は含まない。
import { JIN_BRIEF_PRICE } from "@/lib/jin-prices";
import { withPoppyLog } from "@/lib/poppy";
import { getWeeklyBrief } from "@/lib/weekly-brief";
import { corsPreflight, withSolanaOnlyPaywall } from "@/lib/x402-route";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withPoppyLog("/api/jin/brief", withSolanaOnlyPaywall(
  (req: NextRequest) => {
    const body = getWeeklyBrief(new URL(req.url).searchParams.get("week"));
    return NextResponse.json(body, { status: "error" in body ? 404 : 200 });
  },
  {
    price: JIN_BRIEF_PRICE,
    description:
      "Weekly Japan food-inflation brief: this week's official releases (BOJ CGPI, MIC household survey, " +
      "MAFF vegetable prices, etc.) with figures checked against the primary source, press-only figures flagged, " +
      "how they relate to the JIN store-front index, and upcoming release dates. Not the official CPI, not a forecast.",
    resourcePath: "/api/jin/brief",
  },
));

export const OPTIONS = () => corsPreflight();
